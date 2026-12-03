import type { Metadata } from "next";
import Link from "next/link";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@fontsource/fraunces/latin-700.css";
import "@fontsource/bricolage-grotesque/latin-600.css";
import "./course.css";
import { basePath } from "../paths";
import { CourseImage } from "../components/course-image";

export const metadata: Metadata = {
  title: "MIT 6.S190 | Latte Lab",
  description:
    "Coffee as an Experimental Playground. An MIT EECS project-based course for IAP 2027.",
  openGraph: {
    images: [{
      url: "https://lattelab.org/opengraph-image.png?v=2",
      type: "image/png",
      width: 1200,
      height: 630,
      alt: "Latte Lab — MIT’s student-run coffee community, sharing good coffee and even better company.",
    }],
  },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: "https://lattelab.org/favicon.ico",
    apple: { url: "https://lattelab.org/apple-touch-icon.png", sizes: "512x512", type: "image/png" },
  },
};

function LatteLabLogo() {
  return (
    <span className="latte-logo">
      <CourseImage file="logo.svg" width={43} height={43} alt="" />
      latte lab.
    </span>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="site-header">
          <div className="wrap header-row">
            <div className="brand">
              <a aria-label="Latte Lab home" href="https://lattelab.org">
                <LatteLabLogo />
              </a>
              <Link className="course-number" href="/" prefetch={false} aria-label="6.S190 course home">
                6.S190
              </Link>
            </div>
            <nav aria-label="Course navigation">
              <Link prefetch={false} href="/#overview">Overview</Link>
              <Link prefetch={false} href="/#schedule">Schedule</Link>
              <Link prefetch={false} href="/projects">Projects</Link>
              <a className="syllabus-link" href={`${basePath}/materials/syllabus`}>
                Syllabus <span aria-hidden="true">↗</span>
              </a>
              <Link prefetch={false} href="/workspace">Sign in</Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer>
          <div className="wrap footer-inner">
            <div>
              <Link prefetch={false} href="/" className="footer-title">
                Engineering the Senses
              </Link>
              <p>MIT EECS · 6.S190 · IAP 2027</p>
            </div>
            <div className="partners">
              <a href="https://lattelab.org">
                <LatteLabLogo />
              </a>
              <span aria-hidden="true">×</span>
              <CourseImage
                file="pel.webp"
                width={52}
                height={52}
                alt="Perceptual Engineering Lab"
              />
            </div>
          </div>
        </footer>
        <SpeedInsights
          {...(process.env.VERCEL_ENV === "production" && {
            scriptSrc: `${basePath}/speed-insights/script.js`,
            endpoint: `${basePath}/speed-insights/vitals`,
          })}
        />
      </body>
    </html>
  );
}
