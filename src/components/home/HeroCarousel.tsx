import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { PrimaryButton } from '@/components/ui/PrimaryButton';

export interface HeroSlide {
  id: string;
  imageUrl: string;
  imageAlt: string;
  headingPrefix: string;
  headingHighlight: string;
  subheading: string;
  ctaLabel: string;
  ctaTo: string;
}

interface HeroCarouselProps {
  slides: HeroSlide[];
}

export function HeroCarousel({ slides }: HeroCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const current = slides[activeIndex] ?? slides[0];
  if (!current) return null;

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured cricket highlights"
      className="relative h-[380px] w-full overflow-hidden rounded-3xl border border-[#00E6A0]/30 bg-[#020B16] shadow-[0_0_45px_-16px_rgba(0,230,160,0.45)] sm:h-[420px] lg:h-[460px]"
    >
      {/* Background Stadium + Player Images */}
      {slides.map((slide, idx) => (
        <img
          key={slide.id}
          src={slide.imageUrl}
          alt={slide.imageAlt}
          loading={idx === 0 ? 'eager' : 'lazy'}
          className={`absolute inset-0 h-full w-full object-cover object-right transition-opacity duration-700 sm:object-center ${
            idx === activeIndex ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        />
      ))}

      {/* Dark Sports Gradient Overlay for Legibility */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#020B16]/95 via-[#020B16]/72 to-[#020B16]/15" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#020B16]/85 via-transparent to-[#020B16]/25" />

      {/* Left-Aligned Hero Content */}
      <div className="relative z-10 flex h-full flex-col justify-between p-6 sm:p-10 lg:p-12">
        <div className="my-auto max-w-[260px] space-y-3 sm:max-w-lg sm:space-y-4">
          <h1 className="font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-[#F4F8FF] sm:text-4xl lg:text-5xl">
            {current.headingPrefix}
            <span className="mt-0.5 block bg-gradient-to-r from-[#00E6A0] to-[#00FFC3] bg-clip-text text-transparent">
              {current.headingHighlight}
            </span>
          </h1>

          <p className="text-xs leading-relaxed text-[#D0DCF0] sm:max-w-md sm:text-base">
            {current.subheading}
          </p>

          <div className="pt-1">
            <Link to={current.ctaTo} className="inline-block">
              <PrimaryButton
                size="md"
                className="!rounded-full !bg-gradient-to-r !from-[#00E6A0] !to-[#00FFC3] px-5 py-2.5 !text-[#020B16] font-bold shadow-[0_0_26px_-4px_rgba(0,230,160,0.8)] hover:brightness-105 sm:px-6 sm:py-3"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                {current.ctaLabel}
              </PrimaryButton>
            </Link>
          </div>
        </div>

        {/* Centered Carousel Indicator Dots */}
        <div className="relative flex items-center justify-center pt-2">
          <div className="flex items-center gap-2" role="tablist" aria-label="Slide indicators">
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Go to slide ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  idx === activeIndex
                    ? 'w-6 bg-[#00E6A0] shadow-[0_0_12px_rgba(0,255,195,0.85)]'
                    : 'w-2 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>

          {slides.length > 1 && (
            <div className="absolute right-0 hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#071526]/80 text-[#F4F8FF] backdrop-blur-md transition hover:border-[#00E6A0]/60 hover:text-[#00E6A0] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#071526]/80 text-[#F4F8FF] backdrop-blur-md transition hover:border-[#00E6A0]/60 hover:text-[#00E6A0] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
