
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const callback = req.body ?? {};

    const transactionId = String(
      callback.TransactionID ?? ""
    );

    const reference = String(
      callback.TransactionReference ?? ""
    );

    if (!transactionId || !reference) {
      return res.status(400).json({
        success: false,
        message: "Missing transaction ID or reference",
      });
    }

    const apiKey = process.env.PAYWAVE_API_KEY;
    const email = process.env.PAYWAVE_EMAIL;
    const baseUrl = process.env.PAYWAVE_API_URL;

    if (!apiKey || !email || !baseUrl) {
      console.error("Paywave verification credentials missing");

      return res.status(500).json({
        success: false,
        message: "Payment verification unavailable",
      });
    }

    // Find the original transaction.
    const { data: topup, error: lookupError } =
      await supabaseAdmin
        .from("paywave_topups")
        .select("*")
        .eq("reference", reference)
        .maybeSingle();

    if (lookupError) {
      throw lookupError;
    }

    if (!topup) {
      return res.status(404).json({
        success: false,
        message: "Top-up transaction not found",
      });
    }

    // Already credited: acknowledge duplicate callback.
    if (topup.status === "completed") {
      return res.status(200).json({
        success: true,
        message: "Transaction already processed",
      });
    }

    if (topup.status !== "pending") {
      return res.status(200).json({
        success: true,
        message: "Transaction already closed",
      });
    }

    // Independently verify with Paywave.
    const verificationResponse = await fetch(
      `${baseUrl.replace(/\/+$/, "")}/v1/tstatus`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          api_key: apiKey,
          email,
          transaction_request_id: transactionId,
        }),
        signal: AbortSignal.timeout(20000),
      }
    );

    const verificationText = await verificationResponse.text();

    let verified: any;

    try {
      verified = JSON.parse(verificationText);
    } catch {
      throw new Error("Invalid Paywave verification response");
    }

    if (!verificationResponse.ok) {
      console.error("Paywave verification failed:", verified);

      return res.status(503).json({
        success: false,
        message: "Could not verify payment yet",
      });
    }

    // Confirm that Paywave returned the same transaction.
    if (
      String(verified.CheckoutRequestID ?? "") !==
        String(callback.CheckoutRequestID ?? "") &&
      callback.CheckoutRequestID
    ) {
      return res.status(400).json({
        success: false,
        message: "Checkout request mismatch",
      });
    }

    if (
      String(verified.TransactionReference ?? "") !== reference
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment reference mismatch",
      });
    }

    if (
      String(verified.TransactionID ?? transactionId) !==
      transactionId
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment transaction ID mismatch",
      });
    }

    const transactionStatus = String(
      verified.TransactionStatus ?? ""
    ).toLowerCase();

    // Payment is not yet completed.
    if (transactionStatus !== "completed") {
      if (
        transactionStatus === "pending" ||
        transactionStatus === ""
      ) {
        return res.status(503).json({
          success: false,
          message: "Payment is not yet confirmed",
        });
      }

      const finalStatus =
        transactionStatus === "cancelled"
          ? "cancelled"
          : "failed";

      const { error: failureError } = await supabaseAdmin
        .from("paywave_topups")
        .update({
          status: finalStatus,
          failure_reason:
            verified.ResultDesc ??
            verified.TransactionStatus ??
            "Payment unsuccessful",
          callback_payload: {
            callback,
            verification: verified,
          },
          provider_response: verified,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference)
        .eq("status", "pending");

      if (failureError) throw failureError;

      return res.status(200).json({
        success: true,
        message: "Payment failure recorded",
      });
    }

    // Verify the actual paid amount.
    const paidAmount = Number(
      verified.TransactionAmount
    );

    if (
      !Number.isSafeInteger(paidAmount) ||
      paidAmount !== Number(topup.amount)
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment amount mismatch",
      });
    }

    // Verify the actual payment phone.
    const paidPhone = String(
      verified.Msisdn ?? ""
    ).replace(/[\s+-]/g, "");

    if (paidPhone !== topup.phone) {
      return res.status(400).json({
        success: false,
        message: "Payment phone number mismatch",
      });
    }

    const receipt =
      verified.TransactionReceipt ??
      callback.TransactionReceipt ??
      null;

    // Atomically credit wallet and complete transaction.
    const { data: credited, error: creditError } =
      await supabaseAdmin.rpc(
        "complete_paywave_topup",
        {
          p_reference: reference,
          p_transaction_request_id: transactionId,
          p_amount: paidAmount,
          p_phone: paidPhone,
          p_receipt: receipt,
          p_callback_payload: {
            callback,
            verification: verified,
          },
        }
      );

    if (creditError) {
      console.error("Wallet credit failed:", creditError);

      return res.status(500).json({
        success: false,
        message: "Unable to credit wallet",
      });
    }

    if (credited !== true) {
      throw new Error("Wallet credit was not confirmed");
    }

    return res.status(200).json({
      success: true,
      message: "Payment verified and wallet credited",
      reference,
    });

  } catch (error) {
    console.error("Paywave callback error:", error);

    return res.status(500).json({
      success: false,
      message: "Callback processing failed",
    });
  }
}
