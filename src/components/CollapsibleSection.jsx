import React, { useEffect, useId, useState } from 'react';

export function ChevronIcon({ open = false, size = 18 }) {
  return (
    <svg
      className={`chevron-icon ${open ? 'is-open' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

/**
 * Panel lipat halus & hemat:
 * - Saat terbuka, konten langsung ter-render sinkron (aman untuk fokus/scroll hasil scan).
 * - Saat ditutup, menunggu animasi singkat lalu di-unmount agar daftar panjang tetap ringan
 *   dan elemen tertutup tidak bisa di-tab.
 */
export function SmoothCollapse({ open, id, className = '', children }) {
  const [rendered, setRendered] = useState(open);
  const [expanded, setExpanded] = useState(open);

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf1 = 0;
      let raf2 = 0;
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setExpanded(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setExpanded(false);
    const timer = setTimeout(() => {
      setRendered(false);
    }, 170);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open && !rendered) return null;

  return (
    <div
      id={id}
      className={`collapse-wrap ${expanded ? 'is-open' : ''} ${className}`}
      aria-hidden={!open}
    >
      <div className="collapse-inner">{children}</div>
    </div>
  );
}

/**
 * Bagian bisa dilipat dengan tombol header min-height 48px,
 * status/hitungan ringkas, dan konten yang hanya dirender saat terbuka.
 */
export default function CollapsibleSection({
  title,
  subtitle = null,
  count = null,
  badge = null,
  open,
  onToggle,
  variant = 'default', // 'default' | 'priority' | 'sisa' | 'tertinggal' | 'done' | 'tool'
  headingLevel = 'h3',
  className = '',
  children,
}) {
  const panelId = useId();
  const HeadingTag = headingLevel;

  return (
    <section
      className={`fold-section fold-section-${variant} ${open ? 'is-open' : ''} ${className}`}
    >
      <HeadingTag className="fold-heading-wrap">
        <button
          type="button"
          className="fold-header"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className="fold-header-main">
            <span className="fold-title">{title}</span>
            {subtitle && <span className="fold-subtitle">{subtitle}</span>}
          </span>

          <span className="fold-header-right">
            {badge}
            {count !== null && count !== undefined && (
              <span className="fold-count num">{count}</span>
            )}
            <ChevronIcon open={open} />
          </span>
        </button>
      </HeadingTag>

      <SmoothCollapse open={open} id={panelId} className="fold-body-wrap">
        <div className="fold-body">{children}</div>
      </SmoothCollapse>
    </section>
  );
}
