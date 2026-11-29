import React, { useEffect, useState } from "react";

interface NavItem {
  label: string;
  href: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Features", href: "#features" },
  { label: "Workflow", href: "#how-it-works" },
  { label: "Editions", href: "#editions" },
  { label: "FAQ", href: "#faq" },
];

export default function HeaderNav() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className={`header-shell${scrolled ? " is-scrolled" : ""}`}>
      <header className={`site-header${scrolled ? " is-scrolled" : ""}`}>
        <div className="header-inner">
          <a href="#top" className="brand-link" aria-label="Coral TeX home">
            <img
              src="/assets/corallogosvg.svg"
              alt=""
              className="brand-mark"
              width={22}
              height={22}
            />
            <span>Coral TeX</span>
          </a>

          <nav
            id="primary-navigation"
            className={`primary-nav${mobileOpen ? " is-open" : ""}`}
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="nav-link"
                onClick={() => setMobileOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="header-actions">
            <a
              href="https://github.com/The-Latech-Company/Coral-Tex"
              target="_blank"
              rel="noopener noreferrer"
              className="nav-link"
            >
              GitHub
            </a>
            <div className="header-cta-reveal">
              <a
                href="https://github.com/The-Latech-Company/Coral-Tex/releases/tag/v1.0.1"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-glow btn-sm"
                tabIndex={scrolled ? 0 : -1}
              >
                <span>Download v1.0.1</span>
              </a>
            </div>
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              aria-controls="primary-navigation"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                {mobileOpen ? (
                  <path d="M18 6L6 18M6 6l12 12" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </header>
    </div>
  );
}
