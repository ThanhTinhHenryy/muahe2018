"use client";

import Link from "next/link";
import { HomeIcon, PlusIcon, UserIcon } from "./icons";

type MobileAppNavProps = {
  active: "lobby" | "profile";
  profileHref: string;
  onHomeClick?: () => void;
  onAction?: () => void;
  actionLabel: string;
};

export default function MobileAppNav({
  active,
  profileHref,
  onHomeClick,
  onAction,
  actionLabel,
}: MobileAppNavProps) {
  const homeClassName = `studio-mobile-tab studio-mobile-tab--home${active === "lobby" ? " is-active" : ""}`;
  const profileClassName = `studio-mobile-tab studio-mobile-tab--profile${active === "profile" ? " is-active" : ""}`;
  const navClassName = `studio-mobile-nav${onAction ? "" : " is-actionless"}`;

  return (
    <nav className={navClassName} aria-label="Điều hướng">
      {onHomeClick ? (
        <button
          className={homeClassName}
          onClick={onHomeClick}
          type="button"
          aria-current={active === "lobby" ? "page" : undefined}
        >
          <HomeIcon width={19} height={19} />
          <span>Sảnh</span>
        </button>
      ) : (
        <Link className={homeClassName} href="/" aria-current={active === "lobby" ? "page" : undefined}>
          <HomeIcon width={19} height={19} />
          <span>Sảnh</span>
        </Link>
      )}

      <div className="studio-mobile-action-slot">
        {onAction && (
          <button
            className="studio-mobile-fab"
            onClick={onAction}
            type="button"
            aria-label={actionLabel}
            title={actionLabel}
          >
            <PlusIcon width={22} height={22} />
          </button>
        )}
      </div>

      <Link className={profileClassName} href={profileHref} aria-current={active === "profile" ? "page" : undefined}>
        <UserIcon width={19} height={19} />
        <span>Cá nhân</span>
      </Link>
    </nav>
  );
}
