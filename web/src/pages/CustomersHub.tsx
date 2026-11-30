import { useSearchParams } from "react-router-dom";
import PageTabs, { useTabParam, type PageTab } from "../components/PageTabs";
import { usePermission } from "../hooks/usePermission";
import Customers from "./Customers";
import Ledger from "./Ledger";
import ShopSupportTickets from "./ShopSupportTickets";

type Tab = "details" | "ledger" | "tickets";

/** /app/customers — customer details, customer ledger, and support tickets as tabs. */
export default function CustomersHub() {
  const { can } = usePermission();
  const [, setParams] = useSearchParams();
  const canCustomers = can("customers", "view");
  const canLedger = can("ledger", "view");

  // A role with only one of the modules goes straight to the one it has
  const tabs: PageTab<Tab>[] = [
    { key: "details", label: "Details", icon: "users", hidden: !canCustomers && canLedger },
    { key: "ledger", label: "Ledger", icon: "book", hidden: !canLedger && canCustomers },
    { key: "tickets", label: "Support Tickets", icon: "message", hidden: !canCustomers },
  ];
  const tab = useTabParam(tabs);

  return (
    <>
      <PageTabs tabs={tabs} active={tab} onSelect={(k) => setParams(k === "details" ? {} : { tab: k })} />
      {tab === "ledger" ? (
        <Ledger />
      ) : tab === "tickets" ? (
        <ShopSupportTickets />
      ) : (
        <Customers />
      )}
    </>
  );
}
