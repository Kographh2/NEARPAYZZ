export function Logo({
  tagline = false,
  className = "",
}: {
  tagline?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex flex-col ${className}`}>
      <span className="text-xl font-extrabold tracking-tight text-white">
        Near<span className="text-[#A855F7]">Pay</span>
      </span>
      {tagline ? (
        <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.28em] text-zinc-500">
          Payments. Closer.
        </span>
      ) : null}
    </span>
  );
}
