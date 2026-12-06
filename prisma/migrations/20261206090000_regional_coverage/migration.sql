CREATE TABLE "RegionalCoverage" (
  "province" TEXT NOT NULL, "city" TEXT NOT NULL, "fsa" TEXT NOT NULL,
  "category" TEXT NOT NULL, "active" BOOLEAN NOT NULL,
  "evidence" TEXT NOT NULL, "reviewer" TEXT NOT NULL,
  "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("province","city","fsa","category")
);
ALTER TABLE "Booking" ADD COLUMN "serviceProvince" TEXT;
ALTER TABLE "Booking" ADD COLUMN "serviceFsa" TEXT;
