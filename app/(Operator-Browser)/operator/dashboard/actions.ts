"use server";

import { createClient } from "@/utils/supabase/server";
import { AccessToken } from "livekit-server-sdk";

type Operator = {
  id: number;
  user_id: string;
  username: string;
};

interface EmergencyRequestUpdateResponse {
  id: number;
  status: string;
  operator_id: number | null;
  created_at: string;
  category?: string;
  resident: {
    first_name: string;
    last_name: string;
  } | null;
}

/**
 * Validates operator authentication, claims a pending emergency request,
 * and generates a secure LiveKit JWT token for communication.
 */
export async function acceptEmergencyRequest(requestId: number) {
  try {
    const supabase = await createClient();

    // 1. Verify that the current operator session is fully authenticated
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: "Operator is not authenticated." };
    }

    const { data: operatorData, error: operatorError } = await supabase
      .from("tbl_operator")
      .select("id, user_id, username")
      .eq("user_id", user.id)
      .single();

    if (operatorError || !operatorData) {
      return { success: false, error: "Failed to locate operator record within the tracking ledger." };
    }

    const operator = operatorData as Operator;

    // 2. Atomic claim: only succeeds if the row is still pending
    const { data: updatedRows, error: updateError } = await supabase
      .from("tbl_emergency_req")
      .update({ status: "active", operator_id: operator.id })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("id, created_at, status, category, resident:tbl_resident(first_name, last_name)");

    if (updateError) {
      return { success: false, error: `Database transaction failed: ${updateError.message}` };
    }

    // Concurrency protection: multiple operators pressing Accept at once
    if (!updatedRows || updatedRows.length === 0) {
      return { success: false, error: "This emergency request has already been claimed by another operator." };
    }

    const tickets = updatedRows as unknown as EmergencyRequestUpdateResponse[];
    const claimedTicket = tickets[0];

    // 3. LiveKit room and identity
    const roomName = `emergency-${requestId}`;
    const rawName = String(operator.username ?? operator.id);
    const participantName = rawName.startsWith("Operator-")
      ? rawName
      : `Operator-${rawName}`;

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!apiKey || !apiSecret) {
      return { success: false, error: "LiveKit configuration credentials are missing on the host dashboard deployment variables." };
    }

    // 4. Access grants valid for 1 hour
    const at = new AccessToken(apiKey, apiSecret, { identity: participantName, ttl: "1h" });
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();

    return {
      success: true,
      roomId: roomName,
      livekitToken: token,
      updatedTicket: claimedTicket,
      error: null,
    };
  } catch (globalError: any) {
    console.error("Operator Accept Action Fatal Crash:", globalError);
    return {
      success: false,
      error: `Server Crash: ${globalError?.message || "Unknown error context during session negotiation."}`,
    };
  }
}

/**
 * Re-issues a token for an active call, only for the operator assigned to it.
 */
export async function joinEmergencyCall(requestId: number) {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: "Operator is not authenticated." };
    }

    const { data: operatorData, error: operatorError } = await supabase
      .from("tbl_operator")
      .select("id, user_id, username")
      .eq("user_id", user.id)
      .single();

    if (operatorError || !operatorData) {
      return { success: false, error: "Failed to locate operator record." };
    }

    const operator = operatorData as Operator;

    // Only the operator who accepted this request can rejoin it.
    const { data: req, error: reqError } = await supabase
      .from("tbl_emergency_req")
      .select("id, status, operator_id")
      .eq("id", requestId)
      .single();

    if (reqError || !req) {
      return { success: false, error: "Emergency request not found." };
    }

    if (req.status !== "active" || req.operator_id !== operator.id) {
      return { success: false, error: "This call is not assigned to you." };
    }

    const roomName = `emergency-${requestId}`;
    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;

    if (!apiKey || !apiSecret) {
      return { success: false, error: "LiveKit configuration credentials are missing." };
    }

    const rawName = String(operator.username ?? operator.id);
    const participantName = rawName.startsWith("Operator-")
      ? rawName
      : `Operator-${rawName}`;

    const at = new AccessToken(apiKey, apiSecret, { identity: participantName, ttl: "1h" });
    at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true });

    const token = await at.toJwt();

    return { success: true, roomId: roomName, livekitToken: token, error: null };
  } catch (globalError: any) {
    console.error("Operator Join Action Fatal Crash:", globalError);
    return {
      success: false,
      error: `Server Crash: ${globalError?.message || "Unknown error context."}`,
    };
  }
}