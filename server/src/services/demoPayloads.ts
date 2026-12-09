import crypto from "crypto";

const DEMO_EVENT_TYPES = [
  "payment.succeeded",
  "order.dispatched",
  "invoice.failed",
  "refund.processed",
] as const;

export function buildDemoWebhookPayload(requestedType?: string): {
  eventType: string;
  payload: Record<string, unknown>;
} {
  const eventType =
    requestedType && requestedType.trim().length > 0
      ? requestedType.trim()
      : DEMO_EVENT_TYPES[Math.floor(Math.random() * DEMO_EVENT_TYPES.length)];

  const suffix = crypto.randomBytes(4).toString("hex");
  const timestamp = new Date().toISOString();

  switch (eventType) {
    case "payment.succeeded":
      return {
        eventType,
        payload: {
          id: `evt_${suffix}`,
          createdAt: timestamp,
          data: {
            paymentIntentId: `pi_${suffix}`,
            customerId: `cus_${crypto.randomBytes(3).toString("hex")}`,
            amount: 14900,
            currency: "usd",
            paymentMethod: "card_visa_4242",
            settled: true,
          },
        },
      };
    case "order.dispatched":
      return {
        eventType,
        payload: {
          id: `evt_${suffix}`,
          createdAt: timestamp,
          data: {
            orderId: `ord_${suffix}`,
            carrier: "UPS_PRIORITY",
            trackingNumber: `1Z999AA101${Math.floor(100000 + Math.random() * 899999)}`,
            warehouse: "us-east-va-02",
            itemsCount: 3,
          },
        },
      };
    case "invoice.failed":
      return {
        eventType,
        payload: {
          id: `evt_${suffix}`,
          createdAt: timestamp,
          data: {
            invoiceId: `inv_${suffix}`,
            subscriptionId: `sub_${crypto.randomBytes(3).toString("hex")}`,
            amountDue: 4900,
            currency: "usd",
            failureCode: "insufficient_funds",
            attemptNumber: 1,
          },
        },
      };
    case "refund.processed":
    default:
      return {
        eventType,
        payload: {
          id: `evt_${suffix}`,
          createdAt: timestamp,
          data: {
            refundId: `re_${suffix}`,
            chargeId: `ch_${crypto.randomBytes(3).toString("hex")}`,
            amountRefunded: 3250,
            currency: "usd",
            reason: "requested_by_customer",
          },
        },
      };
  }
}
