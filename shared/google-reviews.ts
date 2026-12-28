export const GOOGLE_REVIEW_URL = "https://g.page/r/CeZinY_kV0VcEAI/review";
export const GOOGLE_PLACE_ID = "ChIJlT77IkgZyUwR5mKdj-RXRVw";
export const GOOGLE_READ_URL = "https://www.google.com/maps/search/?api=1&query=FixMyDoor%20Services&query_place_id=" + GOOGLE_PLACE_ID;

export interface GoogleReviewPage {
  reviews: { author: string; stars: number; text: string; date: string }[];
  next?: string;
}
