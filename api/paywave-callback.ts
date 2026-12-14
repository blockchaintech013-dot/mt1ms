
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  // Only accept POST requests.
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed. Use POST.",
    });
  }

  try {
    // ------------------------------------------------
    // SUPABASE CONFIGURATION
    // Use the SAME environment variables as stkpush.ts
    // ------------------------------------------------

    const supabaseUrl =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Supabase configuration missing:", {
        supabaseUrl: !!supabaseUrl,
        serviceRoleKey: !!serviceRoleKey,
      });

      return res.status(500).json({
        success: false,
        message: "Database service is not configured",
      });
    }

    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // ------------------------------------------------
    // RECEIVE PAYWAVE CALLBACK
    // ------------------------------------------------

    const callback = req.body ?? {};

    console.log("Paywave callback received:", callback);

    const transactionId = String(
      callback.TransactionID ?? ""
    );

    const reference = String(
      callback.TransactionReference ?? ""
    );

    if (!transactionId || !reference) {
      console.error("Missing callback fields:", {
        transactionId,
        reference,
        callback,
      });

      return res.status(400).json({
        success: false,
        message: "Missing transaction ID or reference",
      });
    }

    // ------------------------------------------------
    // PAYWAVE CREDENTIALS
    // ------------------------------------------------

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

    // ------------------------------------------------
    // FIND ORIGINAL TOP-UP
    // ------------------------------------------------

    const {
      data: topup,
      error: lookupError,
    } = await supabaseAdmin
      .from("paywave_topups")
      .select("*")
      .eq("reference", reference)
      .maybeSingle();

    if (lookupError) {
      console.error("Top-up lookup failed:", lookupError);
      throw lookupError;
    }

    if (!topup) {
      return res.status(404).json({
        success: false,
        message: "Top-up transaction not found",
      });
    }

    // Already credited.
    if (topup.status === "completed") {
      return res.status(200).json({
        success: true,
        message: "Transaction already processed",
      });
    }

    // Do not process closed transactions.
    if (topup.status !== "pending") {
      return res.status(200).json({
        success: true,
        message: "Transaction already closed",
      });
    }

    // ------------------------------------------------
    // VERIFY PAYMENT DIRECTLY WITH PAYWAVE
    // ------------------------------------------------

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

    const verificationText =
      await verificationResponse.text();

    let verified: any;

    try {
      verified = JSON.parse(verificationText);
    } catch {
      console.error(
        "Invalid Paywave verification response:",
        verificationText
      );

      throw new Error(
        "Invalid Paywave verification response"
      );
    }

    console.log("Paywave verification response:", verified);

    if (!verificationResponse.ok) {
      console.error(
        "Paywave verification HTTP error:",
        verificationResponse.status,
        verified
      );

      return res.status(503).json({
        success: false,
        message: "Could not verify payment yet",
      });
    }

    // ------------------------------------------------
    // VERIFY TRANSACTION IDENTIFIERS
    // ------------------------------------------------

    if (
      callback.CheckoutRequestID &&
      String(verified.CheckoutRequestID ?? "") !==
        String(callback.CheckoutRequestID)
    ) {
      return res.status(400).json({
        success: false,
        message: "Checkout request mismatch",
      });
    }

    if (
      String(verified.TransactionReference ?? "") !==
      reference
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

    // ------------------------------------------------
    // CHECK PAYMENT STATUS
    // ------------------------------------------------

    const transactionStatus = String(
      verified.TransactionStatus ?? ""
    ).toLowerCase();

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

      const { error: failureError } =
        await supabaseAdmin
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

      if (failureError) {
        console.error(
          "Could not update failed transaction:",
          failureError
        );

        throw failureError;
      }

      return res.status(200).json({
        success: true,
        message: "Payment failure recorded",
      });
    }

    // ------------------------------------------------
    // VERIFY PAYMENT AMOUNT
    // ------------------------------------------------

    const paidAmount = Number(
      verified.TransactionAmount
    );

    if (
      !Number.isSafeInteger(paidAmount) ||
      paidAmount !== Number(topup.amount)
    ) {
      console.error("Payment amount mismatch:", {
        expected: topup.amount,
        received: verified.TransactionAmount,
      });

      return res.status(400).json({
        success: false,
        message: "Payment amount mismatch",
      });
    }

    // ------------------------------------------------
    // VERIFY PAYMENT PHONE
    // ------------------------------------------------

    const paidPhone = String(
      verified.Msisdn ?? ""
    ).replace(/[\s+-]/g, "");

    if (paidPhone !== topup.phone) {
      console.error("Payment phone mismatch:", {
        expected: topup.phone,
        received: paidPhone,
      });

      return res.status(400).json({
        success: false,
        message: "Payment phone number mismatch",
      });
    }

    // ------------------------------------------------
    // CREDIT WALLET ATOMICALLY
    // ------------------------------------------------

    const receipt =
      verified.TransactionReceipt ??
      callback.TransactionReceipt ??
      null;

    const {
      data: credited,
      error: creditError,
    } = await supabaseAdmin.rpc(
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
      console.error(
        "Wallet credit RPC failed:",
        creditError
      );

      return res.status(500).json({
        success: false,
        message: "Unable to credit wallet",
      });
    }

    if (credited !== true) {
      console.error(
        "Wallet credit was not confirmed:",
        credited
      );

      throw new Error(
        "Wallet credit was not confirmed"
      );
    }

    console.log(
      "Paywave top-up successfully completed:",
      reference
    );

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
