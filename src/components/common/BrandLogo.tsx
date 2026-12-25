import { cn } from '@/lib/utils';

type BrandLogoProps = {
  header?: boolean;
  className?: string;
};

export function BrandLogo({ header = false, className }: BrandLogoProps) {
  return (
    <span
      className={cn(
        'flex w-fit items-center gap-[0.55em] whitespace-nowrap text-lg font-bold leading-none tracking-[0.1em] text-black',
        header && 'gap-[0.2em] text-[26px] font-medium tracking-[-0.05em] md:text-[30px]',
        className,
      )}
    >
      {header ? (
        <span
          aria-hidden="true"
          className="aspect-[1039/876] w-[1em] shrink-0 bg-[#293249]"
          style={{ mask: 'url(/assets/bookmoa-open-book-black.svg) center / contain no-repeat' }}
        />
      ) : (
        <img src="/assets/bookmoa-open-book-black.svg" width={1039} height={876} alt="" className="h-auto w-[1.8em] shrink-0" />
      )}
      {header ? (
        <span
          className="bookmoa-word text-[22px] tracking-[-0.05em] md:text-[26px]"
          style={{
            fontFamily: 'Futura, "Century Gothic", "Avenir Next", sans-serif',
            fontSynthesis: 'none',
            transform: 'translateY(-0.01em)',
          }}
        >
          bookmoa
        </span>
      ) : (
        <span style={{ fontFamily: '"Helvetica Neue", Arial, sans-serif' }}>BOOKMOA</span>
      )}
    </span>
  );
}
