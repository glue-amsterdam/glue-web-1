import { getAddons, getPlanCurrency } from "@/app/actions/addons";
import { AddonsManager } from "@/components/admin/addons/AddonsManager";

export default async function AddonsPage() {
  const [addons, planCurrency] = await Promise.all([
    getAddons(),
    getPlanCurrency(),
  ]);

  return (
    <div className="rounded-lg bg-white p-4 shadow-md">
      <h1 className="title-text mb-2">Add-ons</h1>
      <p className="mb-6 text-muted-foreground">
        Optional items participants can add to their package. Prices use{" "}
        {planCurrency}, the same currency as the plans.
      </p>
      <AddonsManager initialAddons={addons} planCurrency={planCurrency} />
    </div>
  );
}
