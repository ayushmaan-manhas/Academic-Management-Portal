// The soft aurora glows behind every page: three large radial gradients that drift
// slowly, under a faint noise texture so the gradients don't band.
// They are gradients, not blurred shapes, because big blur filters are slow on phones.
// Only transform animates. It is decoration, so it is hidden from screen readers.
export function AuroraBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-[30%] -left-[20%] size-[80vmax] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]" />
      <div className="absolute top-[10%] -right-[30%] size-[75vmax] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-plum),transparent)] [animation-delay:-8s] [animation-direction:alternate-reverse]" />
      <div className="absolute -bottom-[35%] left-[15%] size-[70vmax] animate-drift rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-leaf),transparent)] [animation-delay:-14s]" />
      <div className="noise absolute inset-0" />
    </div>
  );
}
