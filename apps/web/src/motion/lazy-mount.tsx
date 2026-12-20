import { useEffect, useRef, useState, type ReactNode } from 'react';

interface LazyMountProps {
  children: ReactNode;
  // Roughly how tall the content will be, in pixels. The space is held open until the
  // content is built, so the page's length (and the scrollbar) is about right from the start.
  minHeight: number;
  // How far below the screen the content may be when it starts to build, in pixels.
  margin?: number;
  // An id for links such as "/#faq". It works before the content is built too.
  id?: string;
  className?: string;
}

// Builds its content only when it is about to scroll into view.
//
// A long page costs the browser real work for every section: creating the elements,
// measuring them, starting their animations. Doing all of that at once, while the page
// is still loading, freezes a phone for a second or more. This spreads the work out:
// a section is built just before the visitor reaches it, and then stays.
//
// An IntersectionObserver tells us when the placeholder comes near the screen without
// our having to listen to every scroll event.
export function LazyMount({ children, minHeight, margin = 250, id, className }: LazyMountProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const element = holder.current;
    if (shown || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
      },
      { rootMargin: `${margin}px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown, margin]);

  return (
    <div ref={holder} id={id} className={className} style={shown ? undefined : { minHeight }}>
      {shown ? children : null}
    </div>
  );
}
