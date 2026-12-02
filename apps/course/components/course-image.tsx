import Image from "next/image";
import type { ImageProps } from "next/image";
import { basePath } from "../paths";

export function CourseImage({
  file,
  alt,
  ...props
}: Omit<ImageProps, "src"> & { file: string }) {
  return <Image {...props} alt={alt} src={`${basePath}/media/${file}`} />;
}
