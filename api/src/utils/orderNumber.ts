import { Transaction } from "sequelize";
import { Order } from "../models";
import { STAMP_NUMBER_RE, nextStampNumber } from "./referenceCode";

const orderNumberTaken = (ownerId: number, transaction?: Transaction) => async (candidate: string) =>
  Boolean(
    await Order.findOne({
      where: { owner_id: ownerId, order_number: candidate },
      attributes: ["id"],
      transaction,
    })
  );

/**
 * Order number: "O" + YYMMDDHHmmss in the shop's timezone, e.g.
 * O261201094924. Older orders keep their ORD000001-style numbers.
 *
 * `requested` is a number the client already showed the user; it is kept
 * when it is in the new format and still free, otherwise a fresh one is made.
 */
export async function nextOrderNumber(params: {
  ownerId: number;
  transaction?: Transaction;
  requested?: string | null;
}): Promise<string> {
  const isTaken = orderNumberTaken(params.ownerId, params.transaction);
  const requested = String(params.requested || "").replace(/^[#\s]+/, "").trim().toUpperCase();
  if (STAMP_NUMBER_RE.test(requested) && requested.startsWith("O") && !(await isTaken(requested))) {
    return requested;
  }
  return nextStampNumber({ prefix: "O", isTaken });
}
