
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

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
  // Reject unsupported methods before initializing services.
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  let reference: string | null = null;

  try {
    // Read environment variables at request time.
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_SERVICE_ROLE_KEY =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    const PAYWAVE_API_URL = process.env.PAYWAVE_API_URL;
    const PAYWAVE_API_KEY = process.env.PAYWAVE_API_KEY;
    const PAYWAVE_EMAIL = process.env.PAYWAVE_EMAIL;

    // Validate configuration before creating clients.
    if (
      !SUPABASE_URL ||
      !SUPABASE_SERVICE_ROLE_KEY ||
      !PAYWAVE_API_URL ||
      !PAYWAVE_API_KEY ||
      !PAYWAVE_EMAIL
    ) {
      console.error("Missing payment environment variables", {
        supabaseUrl: !!SUPABASE_URL,
        supabaseServiceKey: !!SUPABASE_SERVICE_ROLE_KEY,
        paywaveUrl: !!PAYWAVE_API_URL,
        paywaveKey: !!PAYWAVE_API_KEY,
        paywaveEmail: !!PAYWAVE_EMAIL,
      });

      return res.status(500).json({
        success: false,
        message: "Payment service is not configured",
      });
    }

    // Initialize Supabase only after configuration is validated.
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
      `${PAYWAVE_API_URL.replace(/\/+$/, "")}/v1/stkpush`;

    // Authenticate requesting user.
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

    // Validate request body.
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

    // Generate unique server-controlled transaction reference.
    reference = `USH-${randomUUID()}`;

    // Record transaction before initiating payment.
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
      console.error("Top-up insertion failed:", insertError);

      return res.status(500).json({
        success: false,
        message: "Could not create payment transaction",
      });
    }

    // Initiate Paywave Express STK Push.
    const response = await fetch(PAYWAVE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: PAYWAVE_API_KEY,
        email: PAYWAVE_EMAIL,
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

    // Handle HTTP-level rejection from Paywave.
    if (!response.ok) {
      const { error: updateError } = await supabaseAdmin
        .from("paywave_topups")
        .update({
          status: "failed",
          failure_reason: "Paywave rejected STK request",
          provider_response: result,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference)
        .eq("status", "pending");

      if (updateError) {
        console.error("Failed to update rejected transaction:", updateError);
      }

      console.error("Paywave rejected STK request:", result);

      return res.status(502).json({
        success: false,
        message: "STK Push request was rejected",
        reference,
        data: result,
      });
    }

    // Preserve the original working version's HTTP success handling.
    // Do not assume Paywave always returns the same response fields.
    const { error: updateError } = await supabaseAdmin
      .from("paywave_topups")
      .update({
        transaction_request_id:
          result?.transaction_request_id ?? null,
        merchant_request_id:
          result?.MerchantRequestID ?? null,
        checkout_request_id:
          result?.CheckoutRequestID ?? null,
        provider_response: result,
        updated_at: new Date().toISOString(),
      })
      .eq("reference", reference);

    if (updateError) {
      console.error(
        "Could not save Paywave response:",
        updateError
      );
    }

    return res.status(200).json({
      success: true,
      message: "STK Push request submitted",
      reference,
      transactionId:
        result?.transaction_request_id ?? null,
      data: result,
    });

  } catch (error) {
    console.error("STK Push error:", error);

    // Do not mark uncertain requests as failed.
    // Paywave might have received the request already.

    return res.status(500).json({
      success: false,
      message: "Unable to confirm STK Push submission",
      reference,
    });
  }
}
