import React from "react";

export interface LandingImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string;
  alt: string;
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  sizes?: string;
  unoptimized?: boolean;
}

export default function LandingImage({
  src,
  alt,
  fill,
  priority,
  quality: _quality,
  sizes,
  unoptimized: _unoptimized,
  className = "",
  style,
  ...rest
}: LandingImageProps) {
  const fillStyle: React.CSSProperties | undefined = fill
    ? {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        ...style,
      }
    : style;

  return (
    <img
      src={src}
      alt={alt}
      sizes={sizes}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={className}
      style={fillStyle}
      {...rest}
    />
  );
}
