import { ArrowRight, LocateFixed, Search, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, Container, Input } from '../../../components/ui/index.ts';
import { hero } from '../../../content/home-hero.ts';
import { site } from '../../../content/site.ts';
import { cn } from '../../../lib/cn.ts';
import { HeroScene } from './hero-scene.tsx';

// The top of the Home page: the headline, the "find a center" search, and the 3D scene.
//
// Everything here is in the page's first download and animates with plain CSS, so the
// headline and the search box show at once. The 3D scene comes later (see HeroScene).
export function Hero() {
  const navigate = useNavigate();
  const [place, setPlace] = useState('');

  // The search itself happens on "Find a center", which reads these from the address.
  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = place.trim();
    void navigate(text ? `/centers?q=${encodeURIComponent(text)}` : '/centers');
  };

  let wordIndex = 0;

  return (
    <section aria-labelledby="hero-title" className="relative overflow-x-clip">
      {/* The scene sits behind the words: in the corner on a phone, and filling the
          right-hand side on a wide screen. */}
      <HeroScene className="pointer-events-none absolute -top-8 -right-28 h-64 w-88 opacity-45 sm:opacity-60 lg:top-0 lg:right-0 lg:bottom-0 lg:left-[46%] lg:h-auto lg:w-auto lg:opacity-100" />
      <Container className="relative flex items-center pt-4 pb-14 sm:pt-10 lg:min-h-[calc(100svh-9rem)] lg:pb-20">
        <div className="relative max-w-3xl">
          <div className="animate-rise">
            <Badge tone="brand" icon={Sparkles}>
              {site.tagline}
            </Badge>
          </div>

          <h1 id="hero-title" className="mt-5 font-display text-display font-semibold text-ink">
            {hero.headline.map((line, lineIndex) => (
              <span key={line} className="block">
                {line.split(' ').map((word) => {
                  const delay = 80 + wordIndex * 70;
                  wordIndex += 1;
                  return (
                    <span key={word}>
                      <span
                        style={{ animationDelay: `${delay}ms` }}
                        className={cn('inline-block animate-rise', lineIndex > 0 && 'text-aurora')}
                      >
                        {word}
                      </span>{' '}
                    </span>
                  );
                })}
              </span>
            ))}
          </h1>

          <p className="mt-6 max-w-xl animate-settle text-lg leading-8 text-ink-muted">
            {hero.lead}
          </p>

          <div
            style={{ animationDelay: '480ms' }}
            className="glass-strong mt-8 max-w-xl animate-rise rounded-card p-4 shadow-lift sm:p-5"
          >
            <h2 className="font-display text-sm font-medium text-ink">Find a center near you</h2>
            <form onSubmit={handleSubmit} noValidate className="mt-3 flex items-start gap-2">
              <Input
                label="Area or PIN code"
                value={place}
                onChange={(event) => setPlace(event.currentTarget.value)}
                inputMode="search"
                enterKeyHint="search"
                autoComplete="postal-code"
                className="min-w-0 flex-1"
              />
              <Button type="submit" size="lg" className="h-14 px-4" aria-label="Search this area">
                <Search aria-hidden="true" className="size-5" strokeWidth={1.5} />
              </Button>
            </form>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void navigate('/centers?near=me')}
                leftIcon={<LocateFixed aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Use my location
              </Button>
              <Link
                to="/centers"
                className="inline-flex items-center gap-1.5 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink"
              >
                See every branch
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
