import RequireModule from "../components/RequireModule";
import ReportsSection from "../components/ReportsSection";

/** Reports: Sales, Purchase, Stock, Financial and Business, as tabs on one page. */
export default function Reports() {
  return (
    <RequireModule module="reports">
      <ReportsSection />
    </RequireModule>
  );
}
