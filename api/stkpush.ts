
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const PAYWAVE_URL =
  `${process.env.PAYWAVE_API_URL}/v1/stkpush`;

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
  // Only allow POST requests
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const { phone, amount, reference } = req.body;

    // Validate required fields
    if (!phone || !amount || !reference) {
      return res.status(400).json({
        success: false,
        message: "Phone, amount and reference are required",
      });
    }

    // Validate amount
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

    // Normalize and validate phone number
    const msisdn = normalizePhone(String(phone));

    if (!msisdn) {
      return res.status(400).json({
        success: false,
        message: "Invalid Kenyan phone number",
      });
    }

    // Original Paywave credentials check
    const apiKey = process.env.PAYWAVE_API_KEY;
    const email = process.env.PAYWAVE_EMAIL;

    if (!apiKey || !email || !process.env.PAYWAVE_API_URL) {
      console.error("Paywave environment variables missing");

      return res.status(500).json({
        success: false,
        message: "Payment service is not configured",
      });
    }

    // ------------------------------------------------
    // SUPABASE DATABASE ADDITION
    // ------------------------------------------------

    const supabaseUrl =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL;

    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Supabase database configuration missing", {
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

    // Authenticate the logged-in user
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
      console.error("User authentication failed:", authError);

      return res.status(401).json({
        success: false,
        message: "Invalid or expired session",
      });
    }

    // Insert pending transaction BEFORE STK Push
    const { error: insertError } = await supabaseAdmin
      .from("paywave_topups")
      .insert({
        user_id: user.id,
        reference: String(reference),
        amount: paymentAmount,
        phone: msisdn,
        status: "pending",
      });

    if (insertError) {
      console.error("Top-up database insertion failed:", insertError);

      return res.status(500).json({
        success: false,
        message: "Could not save payment transaction",
      });
    }

    // ------------------------------------------------
    // ORIGINAL WORKING PAYWAVE STK PUSH
    // ------------------------------------------------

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
        reference: String(reference),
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

    // If Paywave rejects the request
    if (!response.ok) {
      console.error("Paywave rejected STK request:", result);

      const { error: updateError } = await supabaseAdmin
        .from("paywave_topups")
        .update({
          status: "failed",
          failure_reason: "Paywave rejected STK request",
          provider_response: result,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", String(reference))
        .eq("user_id", user.id);

      if (updateError) {
        console.error("Could not update failed transaction:", updateError);
      }

      return res.status(502).json({
        success: false,
        message: "STK Push request was rejected",
        data: result,
      });
    }

    // Save successful HTTP response from Paywave.
    // Keep status pending until the payment callback confirms payment.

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
      .eq("reference", String(reference))
      .eq("user_id", user.id);

    if (updateError) {
      console.error(
        "Could not save Paywave response:",
        updateError
      );
    }

    // Original successful response, with transaction reference added
    return res.status(200).json({
      success: true,
      message: "STK Push request submitted",
      reference,
      data: result,
    });

  } catch (error) {
    console.error("STK Push error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to initiate payment",
    });
  }
}
