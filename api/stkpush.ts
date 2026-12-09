
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
);

const PAYWAVE_URL =
  `${process.env.PAYWAVE_API_URL?.replace(/\/+$/, "")}/v1/stkpush`;

function normalizePhone(phone: string): string | null {
  let cleaned = phone.replace(/[\s+-]/g, "");

  if (cleaned.startsWith("0")) {
    cleaned = "254" + cleaned.substring(1);
  } else if (
    cleaned.startsWith("7") ||
    cleaned.startsWith("1")
  ) {
    cleaned = "254" + cleaned;
  }

  if (!/^254[17]\d{8}$/.test(cleaned)) {
    return null;
  }

  return cleaned;
}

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

  let reference: string | null = null;

  try {
    // Authenticate the requesting user.
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const accessToken = authorization.substring(7);

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (authError || !user) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired session",
      });
    }

    const { phone, amount } = req.body ?? {};

    if (!phone || amount == null) {
      return res.status(400).json({
        success: false,
        message: "Phone and amount are required",
      });
    }

    const paymentAmount = Number(amount);

    if (
      !Number.isSafeInteger(paymentAmount) ||
      paymentAmount < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Amount must be a whole number greater than zero",
      });
    }

    const msisdn = normalizePhone(String(phone));

    if (!msisdn) {
      return res.status(400).json({
        success: false,
        message: "Invalid Kenyan phone number",
      });
    }

    const apiKey = process.env.PAYWAVE_API_KEY;
    const email = process.env.PAYWAVE_EMAIL;

    if (
      !apiKey ||
      !email ||
      !process.env.PAYWAVE_API_URL ||
      !SUPABASE_URL ||
      !SUPABASE_SERVICE_ROLE_KEY
    ) {
      console.error("Payment environment variables missing");

      return res.status(500).json({
        success: false,
        message: "Payment service is not configured",
      });
    }

    // Generate a unique server-controlled reference.
    reference = `USH-${randomUUID()}`;

    // Create pending transaction BEFORE initiating STK.
    const { error: insertError } = await supabaseAdmin
      .from("paywave_topups")
      .insert({
        user_id: user.id,
        reference,
        amount: paymentAmount,
        phone: msisdn,
        status: "pending",
      });

    if (insertError) {
      console.error("Could not create top-up:", insertError);

      return res.status(500).json({
        success: false,
        message: "Could not create payment transaction",
      });
    }

    // Initiate Paywave STK Push.
    const response = await fetch(PAYWAVE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: apiKey,
        email,
        amount: String(paymentAmount),
        msisdn,
        reference,
      }),
      signal: AbortSignal.timeout(25000),
    });

    const responseText = await response.text();

    let result: any;

    try {
      result = JSON.parse(responseText);
    } catch {
      result = { message: responseText };
    }

    // Save the provider response for troubleshooting.
    if (!response.ok) {
      await supabaseAdmin
        .from("paywave_topups")
        .update({
          status: "failed",
          failure_reason: "Paywave rejected STK request",
          provider_response: result,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference)
        .eq("status", "pending");

      console.error("Paywave rejected STK request:", result);

      return res.status(502).json({
        success: false,
        message: "STK Push request was rejected",
        data: result,
      });
    }

    // Paywave documents ResponseCode 0 as accepted.
    const accepted =
      String(result.ResponseCode) === "0" ||
      String(result.success) === "200";

    if (!accepted) {
      await supabaseAdmin
        .from("paywave_topups")
        .update({
          status: "failed",
          failure_reason:
            result.errorMessage ??
            result.message ??
            "Paywave did not accept the request",
          provider_response: result,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference)
        .eq("status", "pending");

      return res.status(502).json({
        success: false,
        message: "Paywave did not accept the STK request",
        data: result,
      });
    }

    // Store Paywave transaction identifiers.
    const { error: updateError } = await supabaseAdmin
      .from("paywave_topups")
      .update({
        transaction_request_id:
          result.transaction_request_id ?? null,
        merchant_request_id:
          result.MerchantRequestID ?? null,
        checkout_request_id:
          result.CheckoutRequestID ?? null,
        provider_response: result,
        updated_at: new Date().toISOString(),
      })
      .eq("reference", reference);

    if (updateError) {
      // Do not mark as failed: Paywave may already be processing payment.
      console.error(
        "Could not save Paywave response identifiers:",
        updateError
      );
    }

    return res.status(200).json({
      success: true,
      message: "STK Push request submitted",
      reference,
      transactionId: result.transaction_request_id ?? null,
      data: result,
    });

  } catch (error) {
    console.error("STK Push error:", error);

    // Leave an uncertain provider outcome pending.
    // It must not be credited without verification.

    return res.status(500).json({
      success: false,
      message: "Unable to confirm STK Push submission",
      reference,
    });
  }
}
