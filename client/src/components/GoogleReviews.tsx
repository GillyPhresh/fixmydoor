import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, MessageSquareText, PenLine, Star } from "lucide-react";
import { GOOGLE_READ_URL, GOOGLE_REVIEW_URL, type GoogleReviewPage } from "@shared/google-reviews";
import type { Review } from "@shared/types";
import { useDesignLanguage } from "./language";
import "./google-reviews.css";

export default function GoogleReviews({ includeLocal = false }: { includeLocal?: boolean }) {
  const { language, local } = useDesignLanguage();
  const section = useRef<HTMLElement>(null);
  const reviewTrack = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<GoogleReviewPage>({ reviews: [] });
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  async function load(cursor = "", signal?: AbortSignal) {
    setBusy(true);
    try {
      const res = await fetch("/api/google-reviews" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""), { signal });
      if (res.status !== 200) throw new Error();
      const page: GoogleReviewPage = await res.json();
      if (!signal?.aborted) setFeed(prev => ({ next: page.next, reviews: cursor ? prev.reviews.concat(page.reviews) : page.reviews }));
    } catch {
      if (signal?.aborted) return;
      if (cursor) setUnavailable(true);
      else if (includeLocal) {
        // Website feedback has no verified Google publication date or source.
        try {
          const res = await fetch("/api/reviews?limit=3", { signal });
          const { reviews }: { reviews: Review[] } = await res.json();
          if (!signal?.aborted) setFeed({ reviews: reviews.map(r => ({ author: r.name, stars: r.rating, text: r.quote, date: "" })) });
        } catch { /* The direct Google links remain available. */ }
      }
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    if (location.hash === "#google-reviews") section.current?.scrollIntoView();
    void load("", controller.signal);
    return () => controller.abort();
  }, [includeLocal]);

  function moveReviews(direction: -1 | 1) {
    const track = reviewTrack.current;
    if (!track) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * Math.max(260, track.clientWidth * 0.86), behavior: reduceMotion ? "auto" : "smooth" });
  }

  return <section id="google-reviews" className="fmd-reviews" ref={section} aria-labelledby="google-title">
    <div className="gr-intro">
      <div>
        <span className="gr-label"><MessageSquareText aria-hidden size={18} />{local("Google reviews","Avis Google")}</span>
        <h2 id="google-title">{local("How did your repair go?", "Comment s’est passée votre réparation ?")}</h2>
        <p>{local("Tell your neighbours what went well and what we could improve.", "Dites à vos voisins ce que vous avez aimé et ce qu’on pourrait améliorer.")}</p>
      </div>
      <div className="gr-actions">
        <a href={GOOGLE_REVIEW_URL} target="_blank" rel="noopener noreferrer"><PenLine size={17} aria-hidden />{local("Write a Google review","Laisser un avis sur Google")}</a>
        <a href={GOOGLE_READ_URL} target="_blank" rel="noopener noreferrer">{local("Read reviews on Google Maps","Lire les avis sur Google Maps")}<ArrowUpRight size={18} aria-hidden /></a>
      </div>
    </div>
    <div aria-live="polite">
      {feed.reviews.length > 0 && <>
        <div className="gr-review-tools">
          <span>{local("Customer experiences", "Expériences clients")}</span>
          <span className="gr-swipe-hint">{local("Swipe to browse", "Balayez pour parcourir")}</span>
          <div className="gr-review-arrows">
            <button type="button" aria-label={local("Previous reviews", "Avis précédents")} onClick={() => moveReviews(-1)}><ArrowLeft size={18} aria-hidden /></button>
            <button type="button" aria-label={local("Next reviews", "Avis suivants")} onClick={() => moveReviews(1)}><ArrowRight size={18} aria-hidden /></button>
          </div>
        </div>
        <div className="gr-grid" ref={reviewTrack} role="list" aria-label={local("Customer reviews", "Avis clients")}>
        {feed.reviews.map((r, i) => <article key={i} role="listitem">
          <div className="gr-rating" role="img" aria-label={r.stars + local(" out of 5 stars", " étoiles sur 5")}>
            {[1,2,3,4,5].map(n => <Star key={n} size={17} aria-hidden fill={n <= r.stars ? "currentColor" : "none"}/>)}
          </div>
          <strong>{r.author || local("Anonymous","Anonyme")}</strong>
          <small>{r.date ? <>Google · <time dateTime={r.date}>{new Date(r.date).toLocaleDateString(language + "-CA",{dateStyle:"medium"})}</time></> : local("Customer feedback","Témoignage client")}</small>
          {r.text && <p dir="auto">{r.text}</p>}
        </article>)}
        </div>
      </>}
      {unavailable && <p>{local("Open Google Maps to read the remaining reviews.","Consultez Google Maps pour lire les autres avis.")}</p>}
    </div>
    {feed.next && !unavailable && <button type="button" disabled={busy} onClick={() => load(feed.next)}>{busy ? local("Loading…","Chargement…") : local("More reviews","Voir plus d’avis")}</button>}
  </section>;
}
