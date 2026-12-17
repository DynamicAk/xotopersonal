"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cta } from "@/components/shared/ui";
import { backend, type SessionPayment } from "@/services/backend";

import { listenForNotifications } from "@/services/chat";
import { observeRefresh } from "@/services/observeRefresh";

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
  const [fallbackId, setFallbackId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const busyRef = useRef(false);
  const fallbackAttempts = useRef(new Map<string, number>());
  const paid = useRef(false);
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  const confirmPaid = useCallback(() => {
    setFallbackId(undefined);
    setProblem("");
    if (!paid.current) {
      paid.current = true;
      onPaidRef.current();
    }
  }, []);

  const applyPayment = useCallback((payment: SessionPayment) => {
    setPaymentId(payment.payment_id);
    switch (payment.payment_status) {
      case "paid":
        confirmPaid();
        return true;
      case "refunded":
        setProblem("This payment has been refunded.");
        break;
      case "refund_pending":
        setProblem(payment.refund_manual_review
          ? "Your refund needs manual review. Please contact support."
          : "Payment was received after the session closed. A refund is being processed.");
        break;
      case "expired":
        setProblem("This checkout expired. Start a new payment attempt.");
        break;
      case "failed":
        setProblem("The payment did not go through. You can try again.");
        break;
      default:
        return false;
    }
    setFallbackId(undefined);
    return true;
  }, [confirmPaid]);

  useEffect(() => {
    let active = true;
    const observer = observeRefresh(async () => {
      const { items } = await backend.getSessionPayments(sessionId);
      const existing = items[0];
      if (!active || !existing) return;
      if (!applyPayment(existing)) {
        setPaymentId(existing.payment_id);
        if (!busyRef.current && !paid.current) setFallbackId(existing.payment_id);
      }
    }, (error) => setProblem(error instanceof Error ? error.message : "Could not load payment status."));
    const stop = listenForNotifications({
      onConnect: observer.refresh,
      onSessionSync: observer.refresh,
      onSessionStatus: (event) => {
        if (event.session_id !== sessionId) return;
        if (event.payment_status === "paid") confirmPaid();
        else if (event.payment_status) observer.refresh();
      },
    });
    observer.refresh();
    window.addEventListener("online", observer.refresh);
    return () => {
      active = false;
      stop();
      observer.stop();
      window.removeEventListener("online", observer.refresh);
    };
  }, [sessionId, applyPayment, confirmPaid]);

  useEffect(() => {
    if (!fallbackId || status === "paid" || status === "refunded" || status === "refund_pending") return;
    let active = true;
    const id = fallbackId;
    let attempts = fallbackAttempts.current.get(id) ?? 0;
    if (attempts >= 4) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      timer = setTimeout(() => void verify(), 5_000 * 2 ** attempts);
    }
    async function verify() {
      attempts += 1;
      fallbackAttempts.current.set(id, attempts);
      try {
        const verified = await backend.verifySessionPayment(sessionId, id);
        if (!active || applyPayment(verified)) return;
      } catch (error) {
        if (!active) return;
        if (attempts === 4) {
          setProblem(error instanceof Error ? error.message : "Could not verify payment.");
          return;
        }
      }
      if (attempts < 4) schedule();
    }
    schedule();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [applyPayment, fallbackId, sessionId, status]);

  async function checkout() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem("");
    setFallbackId(undefined);
    try {
      const order = await backend.createPayment(sessionId, phone, crypto.randomUUID());
      setPaymentId(order.payment_id);
      try {
        await loadCashfreeSdk();
        if (!window.Cashfree) throw new Error("Cashfree checkout is unavailable.");
        const cashfree = window.Cashfree({ mode: order.environment });
        await cashfree.checkout({ paymentSessionId: order.payment_session_id, redirectTarget: "_modal" });
      } catch (error) {
        setProblem(error instanceof Error ? error.message : "Cashfree checkout could not be opened.");
      }
      if (!paid.current) setFallbackId(order.payment_id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not start Cashfree checkout.");
    } finally {
      busyRef.current = false;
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
