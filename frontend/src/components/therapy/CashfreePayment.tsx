"use client";

import { useEffect, useRef, useState } from "react";
import { cta } from "@/components/shared/ui";
import { backend, type SessionPayment } from "@/services/backend";

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => {
      checkout: (options: { paymentSessionId: string; redirectTarget: "_modal" }) => Promise<unknown>;
    };
  }
}

let sdkPromise: Promise<void> | undefined;

function loadCashfreeSdk() {
  if (window.Cashfree) return Promise.resolve();
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () => {
      if (window.Cashfree) resolve();
      else {
        sdkPromise = undefined;
        script.remove();
        reject(new Error("Cashfree checkout did not load."));
      }
    };
    script.onerror = () => {
      sdkPromise = undefined;
      script.remove();
      reject(new Error("Could not load Cashfree checkout. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

export function CashfreePayment({
  sessionId,
  amountPaise,
  status,
  refundManualReview,
  onPaid,
}: {
  sessionId: string;
  amountPaise: number;
  status: SessionPayment["payment_status"] | null | undefined;
  refundManualReview?: boolean;
  onPaid: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [paymentId, setPaymentId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    let attempts = 0;
    async function verifyExisting() {
      try {
        const { items } = await backend.getSessionPayments(sessionId);
        const existing = items[0];
        if (!active || !existing) return;
        setPaymentId(existing.payment_id);
        if (existing.payment_status === "paid") {
          onPaidRef.current();
          return;
        }
        if (existing.payment_status === "refunded") {
          setProblem("This payment has been refunded.");
          return;
        }
        if (existing.payment_status === "refund_pending") {
          setProblem(existing.refund_manual_review
            ? "Your refund needs manual review. Please contact support."
            : "Payment was received after the session closed. A refund is being processed.");
          return;
        }
        if (existing.payment_status === "expired") {
          setProblem("This checkout expired. Start a new payment attempt.");
          return;
        }
        const verified = await backend.verifySessionPayment(sessionId, existing.payment_id);
        if (!active) return;
        if (verified.payment_status === "paid") {
          onPaidRef.current();
        } else if (verified.payment_status === "refunded") {
          setProblem("This payment has been refunded.");
        } else if (verified.payment_status === "refund_pending") {
          setProblem(verified.refund_manual_review
            ? "Your refund needs manual review. Please contact support."
            : "Payment was received after the session closed. A refund is being processed.");
        } else if (verified.payment_status === "expired") {
          setProblem("This checkout expired. Start a new payment attempt.");
        } else if (verified.payment_status === "failed") {
          setProblem("The payment did not go through. You can try again.");
        } else if (attempts++ < 5) {
          timer = window.setTimeout(() => void verifyExisting(), 3000);
        }
      } catch (error) {
        if (active) setProblem(error instanceof Error ? error.message : "Could not load payment status.");
      }
    }
    void verifyExisting();
    return () => { active = false; clearTimeout(timer); };
  }, [sessionId]);

  async function checkout() {
    setBusy(true);
    setProblem("");
    try {
      const order = await backend.createPayment(sessionId, phone, crypto.randomUUID());
      setPaymentId(order.payment_id);
      let checkoutIssue = "";
      try {
        await loadCashfreeSdk();
        if (!window.Cashfree) throw new Error("Cashfree checkout is unavailable.");
        const cashfree = window.Cashfree({ mode: order.environment });
        await cashfree.checkout({ paymentSessionId: order.payment_session_id, redirectTarget: "_modal" });
      } catch (error) {
        checkoutIssue = error instanceof Error ? error.message : "Cashfree checkout could not be opened.";
      }
      const attempts = checkoutIssue ? 1 : 12;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const verified = await backend.verifySessionPayment(sessionId, order.payment_id);
        if (verified.payment_status === "paid") {
          onPaid();
          return;
        }
        if (verified.payment_status === "refunded") {
          setProblem("This payment has been refunded.");
          return;
        }
        if (verified.payment_status === "refund_pending") {
          setProblem(verified.refund_manual_review
            ? "Your refund needs manual review. Please contact support."
            : "Payment was received after the session closed. A refund is being processed.");
          return;
        }
        if (verified.payment_status === "expired") {
          setProblem("This checkout expired. Start a new payment attempt.");
          return;
        }
        if (verified.payment_status === "failed") {
          setProblem("The payment did not go through. You can try again.");
          return;
        }
        if (attempt + 1 < attempts) {
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
        }
      }
      setProblem(checkoutIssue || "Payment is still processing. We’ll confirm it before allowing the call.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not start Cashfree checkout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {status === "refund_pending" ? (
        <p role="status">
          {refundManualReview
            ? "Your refund needs manual review. Please contact support."
            : "Payment was received after the session closed. A refund is being processed."}
        </p>
      ) : status === "refunded" ? (
        <p role="status">Payment refunded.</p>
      ) : (
        <>
          <label className="block space-y-1 text-sm font-medium">
            <span>Phone number for Cashfree checkout</span>
            <input
              className="w-full rounded-xl border border-input bg-background px-3 py-2"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+91 98765 43210"
            />
          </label>
          <button type="button" className={cta} disabled={busy || phone.trim().length < 8} onClick={() => void checkout()}>
            {busy ? "Verifying payment…" : status === "failed" || status === "expired" ? `Retry payment · ₹${(amountPaise / 100).toFixed(2)}` : `Pay securely · ₹${(amountPaise / 100).toFixed(2)}`}
          </button>
        </>
      )}
      {problem && <p role="alert" className="text-sm">{problem}</p>}
      {status === "pending" && paymentId && !busy && <p role="status" className="text-sm">Payment pending. Access opens only after Cashfree confirms it.</p>}
    </div>
  );
}
