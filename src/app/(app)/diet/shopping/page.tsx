import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getShopping } from "@/features/diet/queries";
import { ShoppingList } from "@/features/diet/shopping-list";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Shopping list" };

export default async function ShoppingPage() {
  const { id } = await requireUser();
  return (
    <>
      <header className="pb-5 pt-3">
        <Link href="/diet" aria-label="Back to Diet" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 px-1.5 text-heading">Shopping list</h1>
      </header>
      <ShoppingList lines={await getShopping(id)} />
    </>
  );
}
