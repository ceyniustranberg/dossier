// Confirming an order: mark it paid and send the confirmation email.
export async function confirmOrder(db, queue, order) {
  const tx = db.begin();
  tx.put(order.id, { ...order, status: "paid" });
  queue.enqueue("email", { orderId: order.id });
  await tx.commit();
}

export function emailJob(db, outbox) {
  return async ({ orderId }) => {
    const row = db.get(orderId);
    outbox.push({ orderId, subject: row ? `Order ${orderId} is ${row.status}` : `Order ${orderId} is pending` });
  };
}
