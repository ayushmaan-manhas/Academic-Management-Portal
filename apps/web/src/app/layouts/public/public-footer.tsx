import { Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router';
import { Container, Logo, ReduceMotionSwitch } from '../../../components/ui/index.ts';
import { publicNav, site } from '../../../content/site.ts';
import { useAccountLinks } from '../../../features/auth/use-account-links.ts';
import { useAcademy } from '../../../features/branches/branch-queries.ts';
import { formatPhone, telHref } from '../../../lib/format.ts';

const linkClasses =
  'rounded-md text-sm text-ink-muted underline-offset-4 transition-colors duration-150 hover:text-ink hover:underline';

export function PublicFooter() {
  const year = new Date().getFullYear();
  const account = useAccountLinks();
  // The academy's own phone, email and address, from the admin's Settings screen.
  // Until they load, or if none are set, the footer simply leaves them out.
  const contact = useAcademy().data?.contact;

  return (
    <footer className="relative mt-24 border-t border-line">
      <Container className="grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-6 text-ink-muted">{site.blurb}</p>
          {contact && (contact.phone || contact.email || contact.address) ? (
            <ul className="mt-5 grid max-w-xs gap-2.5 text-sm">
              {contact.phone ? (
                <li>
                  <a
                    href={telHref(contact.phone)}
                    className={`inline-flex items-center gap-2 ${linkClasses}`}
                  >
                    <Phone aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
                    {formatPhone(contact.phone)}
                  </a>
                </li>
              ) : null}
              {contact.email ? (
                <li>
                  <a
                    href={`mailto:${contact.email}`}
                    className={`inline-flex items-center gap-2 break-all ${linkClasses}`}
                  >
                    <Mail
                      aria-hidden="true"
                      className="size-4 shrink-0 text-brand"
                      strokeWidth={1.5}
                    />
                    {contact.email}
                  </a>
                </li>
              ) : null}
              {contact.address ? (
                <li className="flex items-start gap-2 whitespace-pre-line text-ink-muted">
                  <MapPin
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-brand"
                    strokeWidth={1.5}
                  />
                  {contact.address}
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>

        <nav aria-label="Explore">
          <h2 className="font-display text-xs font-medium tracking-wider text-ink uppercase">
            Explore
          </h2>
          <ul className="mt-4 grid gap-3">
            {publicNav.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={linkClasses}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Students and parents">
          <h2 className="font-display text-xs font-medium tracking-wider text-ink uppercase">
            Students and parents
          </h2>
          <ul className="mt-4 grid gap-3">
            {account.secondary ? (
              <li>
                <Link to={account.secondary.to} className={linkClasses}>
                  {account.secondary.label}
                </Link>
              </li>
            ) : null}
            <li>
              <Link to={account.primary.to} className={linkClasses}>
                {account.primary.label}
              </Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className="font-display text-xs font-medium tracking-wider text-ink uppercase">
            Preferences
          </h2>
          <ReduceMotionSwitch className="mt-4" />
        </div>
      </Container>

      <Container className="border-t border-line py-6">
        <p className="text-sm text-ink-muted">
          © {year} {site.name}. All rights reserved.
        </p>
      </Container>
    </footer>
  );
}
