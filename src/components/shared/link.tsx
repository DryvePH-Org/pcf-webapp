"use client";

import NextLink, { useLinkStatus } from "next/link";
import { useContext, useLayoutEffect, type ComponentProps } from "react";

import { GoContext, noteOpened, startGoing } from "@/lib/going";

/**
 * The link of this app: next/link that also says where it is going while the page is on its way (see lib/going.ts).
 * `closes`: this link disappears when it is tapped (its menu or bubble closes), so the page frame keeps track instead.
 */
export default function Link({ children, closes = false, ...props }: ComponentProps<typeof NextLink> & { closes?: boolean }) {
  const frame = useContext(GoContext);
  const href = typeof props.href === "string" ? props.href : (props.href.pathname ?? "");
  return (
    <NextLink
      {...props}
      onNavigate={(event) => {
        props.onNavigate?.(event);
        if (closes && frame) {
          event.preventDefault();
          frame(href, { scroll: props.scroll });
        } else if (props.scroll !== false) noteOpened(href);
      }}
    >
      {children}
      {closes ? null : <OnItsWay href={href} />}
    </NextLink>
  );
}

// next/link says "pending" only when it had to wait: a page fetched ahead opens without it
function OnItsWay({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  useLayoutEffect(() => (pending ? startGoing(href) : undefined), [pending, href]);
  return pending ? <span hidden data-going /> : null;
}
