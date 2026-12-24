import { addDays } from "@/lib/time";
import { DISTRIBUTOR } from "./cards";

// A small invoice to try the upload with, in the sandbox only. Dated the first day
// after the sample data ends, with one item Mise has seen and one it has not, so the
// visitor also sees the matching step. Suppliers are the sample businesses' own.

export interface SampleInvoice { supplier: string; name: string; text: string }

export function sampleInvoice(suppliers: string[], end: string): SampleInvoice | null {
  const day = addDays(end, 1);
  const no = day.replace(/-/g, "");
  if (suppliers.includes("Two Rivers Roasting")) {
    return { supplier: "Two Rivers Roasting", name: "two-rivers-sample.csv", text: [
      "invoice_number,invoice_date,sku,description,qty,uom,pack,size,size_unit,amount",
      `TR-${no}-S,${day},TR-ESP5,"Corner Blend espresso, 5 lb",6,case,1,5,lb,372.00`,
      `TR-${no}-S,${day},TR-CAR64,"Caramel sauce, 64 fl oz",2,each,1,64,fl oz,37.00`, ""].join("\n") };
  }
  if (suppliers.includes(DISTRIBUTOR)) {
    return { supplier: DISTRIBUTOR, name: "great-lakes-sample.csv", text: [
      "invoice_number,invoice_date,sku,description,qty,uom,pack,size,size_unit,amount",
      `GLH-${no}-S,${day},GLH-MAG130,"Magnetic holder, 130 pt",2,case,25,1,each,95.00`, ""].join("\n") };
  }
  return null;
}
