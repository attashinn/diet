import React from "react";
import { Link } from "react-router-dom";

export interface LandingLinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  prefetch?: boolean;
  scroll?: boolean;
  replace?: boolean;
}

export default function LandingLink({
  href,
  prefetch: _prefetch,
  scroll: _scroll,
  replace,
  children,
  onClick,
  ...rest
}: LandingLinkProps) {
  const isExternal =
    href.startsWith("http://") ||
    href.startsWith("https://") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:");

  if (isExternal) {
    return (
      <a href={href} onClick={onClick} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <Link to={href} replace={replace} onClick={onClick} {...rest}>
      {children}
    </Link>
  );
}
