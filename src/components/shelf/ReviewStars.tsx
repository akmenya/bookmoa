import { useState } from 'react';
import { Star } from 'lucide-react';

type Props = {
  rating: number;
  onChange?: (rating: number) => void;
  disabled?: boolean;
};

export function ReviewStars({rating, onChange, disabled}: Props) {
  const [hover, setHover] = useState<number>();
  const value = hover ?? rating;
  const label = rating ? '별점 ' + rating + '점' : '별점 없음';
  return <div className="review-stars" role={onChange ? 'group' : 'img'} aria-label={label}
    onPointerLeave={() => setHover(undefined)}>
    {[1,2,3,4,5].map(star => (
      <div key={star} className="review-star">
        <Star aria-hidden="true"/>
        {value >= star - .5 && <Star aria-hidden="true" className="review-star-fill"
          style={{clipPath: value < star ? 'inset(0 50% 0 0)' : undefined}}/>}
        {onChange && [star - .5, star].map(points => (
          <button type="button" key={points} aria-label={points + '점'} aria-pressed={rating === points}
            title={points + '점' + (points === rating ? ' 해제' : '')} disabled={disabled}
            onPointerEnter={e => {if (e.pointerType === 'mouse') setHover(points);}}
            onClick={() => {setHover(undefined); onChange(points === rating ? 0 : points);}}/>
        ))}
      </div>
    ))}
  </div>;
}
