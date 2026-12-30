import { redirect } from "next/navigation";

export default function RatesIndexPage() {
  redirect("/admin/rates/plans");
}
