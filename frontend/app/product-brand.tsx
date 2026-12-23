import Image from "next/image";

export function ProductBrand() {
  return (
    <span className="inline-flex items-center gap-2 text-base font-bold tracking-tight">
      <Image src="/icon.svg" alt="" width={34} height={34} />
      TallyDock
    </span>
  );
}
