import { Transaction } from "sequelize";
import { InvoiceCounter, Sale } from "../models";
import { nextStampNumber } from "./referenceCode";

/**
 * Generates the next invoice number for a shop: "I" + YYMMDDHHmmss,
 * e.g. "I261201094924". Older bills keep their INV000001-style numbers.
 */
export async function nextInvoiceNumber(params: {
  ownerId: number;
  shopId: number;
  transaction: Transaction;
}): Promise<string> {
  const { ownerId, shopId, transaction: t } = params;

  await InvoiceCounter.findOrCreate({
    where: { owner_id: ownerId, shop_id: shopId },
    defaults: { owner_id: ownerId, shop_id: shopId, last_number: 0 },
    transaction: t,
  });

  const counter = (await InvoiceCounter.findOne({
    where: { owner_id: ownerId, shop_id: shopId },
    transaction: t,
    lock: t.LOCK.UPDATE,
  }))!;

  // Invoice number = "I" + YYMMDDHHmmss in the shop's timezone. The counter
  // row lock above still serialises bills for this shop; the number must not
  // be used by any bill of this owner.
  const invoiceNumber = await nextStampNumber({
    prefix: "I",
    isTaken: async (candidate) =>
      Boolean(
        await Sale.findOne({
          where: { owner_id: ownerId, invoice_number: candidate },
          attributes: ["id"],
          transaction: t,
        })
      ),
  });
  counter.last_number = counter.last_number + 1;
  await counter.save({ transaction: t });
  return invoiceNumber;
}
