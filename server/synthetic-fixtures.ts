import type { InterestOption } from "@/lib/constants";
import {
  getCalendarPartsInTimezone,
  shiftCalendarDays,
  zonedMidnightToUtc,
} from "@/lib/timezone";

export interface RawSyntheticUser {
  _id: string;
  name: unknown;
  email: unknown;
  organisation?: unknown;
  country: unknown;
  latestInterest?: InterestOption;
  timezone: string;
  /** Intentionally present in raw schema to verify v1 omits it everywhere. */
  status: "ACTIVE" | "DELETED" | "ONHOLD";
  createdAt: Date;
  updatedAt: Date;
}

export interface RawSyntheticBusinessInfo {
  _id: string;
  userId: string;
  organisation?: unknown;
  country: unknown;
  interest: InterestOption;
  message: string;
  consent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RawSyntheticUtmCampaign {
  _id: string;
  userId: string;
  businessInfoId: string;
  route: unknown;
  utm_source?: unknown;
  utm_medium?: unknown;
  utm_campaign?: unknown;
  utm_content?: unknown;
  utm_term?: unknown;
  /** Intentionally present in raw docs to verify v1 never leaks them. */
  clientIp?: string;
  userAgent?: string;
  gclid?: string;
  fbclid?: string;
  platform?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SyntheticDataset {
  users: RawSyntheticUser[];
  businessInfos: RawSyntheticBusinessInfo[];
  utmCampaigns: RawSyntheticUtmCampaign[];
}

function istTime(
  baseNow: Date,
  deltaDays: number,
  hour: number,
  minute: number,
): Date {
  const today = getCalendarPartsInTimezone(baseNow);
  const shifted = shiftCalendarDays(today, deltaDays);
  const midnightUtc = zonedMidnightToUtc(shifted);
  return new Date(midnightUtc.getTime() + (hour * 60 + minute) * 60_000);
}

/**
 * Generates deterministic, 100% fictional IBGF synthetic fixtures anchored to the
 * current Asia/Kolkata calendar date so Today, Last 7 Days, and Custom Range
 * views always demonstrate realistic returning leads, UTM attribution,
 * unattributed enquiries, missing campaign docs, and orphan data-quality notices.
 */
export function createDefaultSyntheticDataset(
  now: Date = new Date(),
): SyntheticDataset {
  const u1 = "676000000000000000000001"; // Returning user created 45d ago, multiple enquiries
  const u2 = "676000000000000000000002"; // Today enquiry with full 5-key UTMs + unapproved metadata
  const u3 = "676000000000000000000003"; // Today enquiry with empty campaign doc (no captured UTMs)
  const u4 = "676000000000000000000004"; // Today enquiry with missing campaign doc (legacy)
  const u5 = "676000000000000000000005"; // 2 days ago, attributed
  const u6 = "676000000000000000000006"; // 3 days ago, multi-enquiry across different campaigns
  const u7 = "676000000000000000000007"; // 5 days ago, unattributed
  const u8 = "676000000000000000000008"; // 6 days ago (edge of 7-day window)
  const u9 = "676000000000000000000009"; // 14 days ago (outside 7-day window, visible in Custom Range)
  const u10 = "676000000000000000000010"; // Today, Unicode name & organisation
  const u11 = "676000000000000000000011"; // 1 day ago, India
  const u12 = "676000000000000000000012"; // 4 days ago, Portugal
  const missingOrphanUserId = "6760000000000000000000ff";

  const users: RawSyntheticUser[] = [
    {
      _id: u1,
      name: "Meera Nair",
      email: "meera.nair@coastal-athletics.example",
      organisation: "Malabar Coastal Sports Council",
      country: "India",
      latestInterest: "Host destination",
      timezone: "Asia/Kolkata",
      status: "ACTIVE",
      createdAt: istTime(now, -45, 11, 15),
      updatedAt: istTime(now, 0, 14, 20),
    },
    {
      _id: u2,
      name: "Lucas Ferreira",
      email: "l.ferreira@praiasports.example",
      organisation: "Atlântico Beach Events",
      country: "Brazil",
      latestInterest: "Business partnership",
      timezone: "America/Sao_Paulo",
      status: "ACTIVE",
      createdAt: istTime(now, 0, 10, 45),
      updatedAt: istTime(now, 0, 10, 45),
    },
    {
      _id: u3,
      name: "Hannah Lindholm",
      email: "hannah@nordicsand.example",
      organisation: "Nordic Beach Volleyball Union",
      country: "Sweden",
      latestInterest: "Federation membership",
      timezone: "Europe/Stockholm",
      status: "ONHOLD",
      createdAt: istTime(now, 0, 9, 10),
      updatedAt: istTime(now, 0, 9, 10),
    },
    {
      _id: u4,
      name: "Koji Takahashi",
      email: "k.takahashi@shonan-surf.example",
      country: "Japan",
      latestInterest: "Athlete & coaching development",
      timezone: "Asia/Tokyo",
      status: "ACTIVE",
      createdAt: istTime(now, 0, 8, 5),
      updatedAt: istTime(now, 0, 8, 5),
    },
    {
      _id: u5,
      name: "Sofia Papadopoulou",
      email: "sofia@aegean-games.example",
      organisation: "Aegean Tourism Authority",
      country: "Greece",
      latestInterest: "Host destination",
      timezone: "Europe/Athens",
      status: "ACTIVE",
      createdAt: istTime(now, -2, 16, 30),
      updatedAt: istTime(now, -2, 16, 30),
    },
    {
      _id: u6,
      name: "Daniel Okafor",
      email: "daniel.okafor@westcoastmedia.example",
      organisation: "West Coast Broadcast Group",
      country: "Nigeria",
      latestInterest: "Media & commercial rights",
      timezone: "Africa/Lagos",
      status: "ACTIVE",
      createdAt: istTime(now, -20, 13, 0),
      updatedAt: istTime(now, -1, 18, 40),
    },
    {
      _id: u7,
      name: "Claire Beaumont",
      email: "claire.beaumont@cotedazur-sport.example",
      organisation: "Riviera Youth Beach Club",
      country: "France",
      latestInterest: "Games updates",
      timezone: "Europe/Paris",
      status: "ACTIVE",
      createdAt: istTime(now, -5, 12, 15),
      updatedAt: istTime(now, -5, 12, 15),
    },
    {
      _id: u8,
      name: "Liam Henderson",
      email: "liam@goldcoast-beach.example",
      organisation: "Queensland Coastal Events",
      country: "Australia",
      latestInterest: "Host destination",
      timezone: "Australia/Brisbane",
      status: "ACTIVE",
      createdAt: istTime(now, -6, 6, 45),
      updatedAt: istTime(now, -6, 6, 45),
    },
    {
      _id: u9,
      name: "Nadia Al-Mansoori",
      email: "nadia@gulfshore-sport.example",
      organisation: "Gulf Shore Sports Commission",
      country: "United Arab Emirates",
      latestInterest: "Business partnership",
      timezone: "Asia/Dubai",
      status: "ACTIVE",
      createdAt: istTime(now, -14, 15, 25),
      updatedAt: istTime(now, -14, 15, 25),
    },
    {
      _id: u10,
      name: "José María Álvarez",
      email: "jose.alvarez@costablanca-federacion.example",
      organisation: "Federación Playa Mediterránea",
      country: "Spain",
      latestInterest: "Federation membership",
      timezone: "Europe/Madrid",
      status: "ACTIVE",
      createdAt: istTime(now, 0, 13, 5),
      updatedAt: istTime(now, 0, 13, 5),
    },
    {
      _id: u11,
      name: "Rohan Deshmukh",
      email: "rohan.deshmukh@konkanbeach.example",
      organisation: "Konkan Beach Games Collective",
      country: "India",
      latestInterest: "General enquiry",
      timezone: "Asia/Kolkata",
      status: "ACTIVE",
      createdAt: istTime(now, -1, 11, 50),
      updatedAt: istTime(now, -1, 11, 50),
    },
    {
      _id: u12,
      name: "Inês Carvalho",
      email: "ines.carvalho@algarve-waves.example",
      organisation: "Algarve Coastal Federation",
      country: "Portugal",
      latestInterest: "Athlete & coaching development",
      timezone: "Europe/Lisbon",
      status: "ACTIVE",
      createdAt: istTime(now, -4, 19, 10),
      updatedAt: istTime(now, -4, 19, 10),
    },
  ];

  const b1 = "676100000000000000000001"; // u1 older enquiry (45d ago)
  const b2 = "676100000000000000000002"; // u1 enquiry 3d ago (linkedin + federation-drive)
  const b3 = "676100000000000000000003"; // u1 enquiry TODAY (google + host-cities-2027)
  const b4 = "676100000000000000000004"; // u2 enquiry TODAY (all 5 UTMs + unapproved metadata)
  const b5 = "676100000000000000000005"; // u3 enquiry TODAY (campaign doc exists, ZERO UTMs)
  const b6 = "676100000000000000000006"; // u4 enquiry TODAY (NO campaign doc at all)
  const b7 = "676100000000000000000007"; // u5 enquiry 2d ago (google + host-cities-2027)
  const b8 = "676100000000000000000008"; // u6 enquiry 3d ago (linkedin + media-rights-q4)
  const b9 = "676100000000000000000009"; // u6 enquiry 1d ago (newsletter + partner-brief)
  const b10 = "676100000000000000000010"; // u7 enquiry 5d ago (no captured UTMs)
  const b11 = "676100000000000000000011"; // u8 enquiry 6d ago (instagram + host-cities-2027)
  const b12 = "676100000000000000000012"; // u9 enquiry 14d ago (outside 7d window)
  const b13 = "676100000000000000000013"; // u10 enquiry TODAY (Unicode + newsletter)
  const b14 = "676100000000000000000014"; // u11 enquiry 1d ago (India, no UTMs)
  const b15 = "676100000000000000000015"; // u12 enquiry 4d ago (Portugal, linkedin)
  const bOrphan = "676100000000000000000099"; // Orphan enquiry TODAY (no matching user doc)

  const businessInfos: RawSyntheticBusinessInfo[] = [
    {
      _id: b1,
      userId: u1,
      organisation: "Kerala Beach Sports Initiative",
      country: "India",
      interest: "Federation membership",
      message:
        "Initial introduction from our regional coastal sports association exploring national affiliation.",
      consent: true,
      createdAt: istTime(now, -45, 11, 15),
      updatedAt: istTime(now, -45, 11, 15),
    },
    {
      _id: b2,
      userId: u1,
      organisation: "Malabar Coastal Sports Council",
      country: "India",
      interest: "Athlete & coaching development",
      message:
        "Requesting coaching clinic requirements for beach kabaddi, beach sprint, and open water swimming.",
      consent: true,
      createdAt: istTime(now, -3, 15, 10),
      updatedAt: istTime(now, -3, 15, 10),
    },
    {
      _id: b3,
      userId: u1,
      organisation: "Malabar Coastal Sports Council",
      country: "India",
      interest: "Host destination",
      message:
        "Following up with our municipal tourism board to propose a multi-sport regional coastal festival in 2027.",
      consent: true,
      createdAt: istTime(now, 0, 14, 20),
      updatedAt: istTime(now, 0, 14, 20),
    },
    {
      _id: b4,
      userId: u2,
      organisation: "Atlântico Beach Events",
      country: "Brazil",
      interest: "Business partnership",
      message:
        "We operate seasonal beach sport arenas in Florianópolis and want to discuss official event partnerships.",
      consent: true,
      createdAt: istTime(now, 0, 10, 45),
      updatedAt: istTime(now, 0, 10, 45),
    },
    {
      _id: b5,
      userId: u3,
      organisation: "Nordic Beach Volleyball Union",
      country: "Sweden",
      interest: "Federation membership",
      message:
        "Interested in the affiliation pathway and eligibility timeline for Nordic beach sport federations.",
      consent: true,
      createdAt: istTime(now, 0, 9, 10),
      updatedAt: istTime(now, 0, 9, 10),
    },
    {
      _id: b6,
      userId: u4,
      country: "Japan",
      interest: "Athlete & coaching development",
      message:
        "Looking to connect youth waveski and life-saving sport coaches with international technical workshops.",
      consent: true,
      createdAt: istTime(now, 0, 8, 5),
      updatedAt: istTime(now, 0, 8, 5),
    },
    {
      _id: b7,
      userId: u5,
      organisation: "Aegean Tourism Authority",
      country: "Greece",
      interest: "Host destination",
      message:
        "Exploring host venue specifications and shoreline sustainability criteria for a Mediterranean beach games stop.",
      consent: true,
      createdAt: istTime(now, -2, 16, 30),
      updatedAt: istTime(now, -2, 16, 30),
    },
    {
      _id: b8,
      userId: u6,
      organisation: "West Coast Broadcast Group",
      country: "Nigeria",
      interest: "Media & commercial rights",
      message:
        "Enquiring about regional streaming distribution and highlight packages for upcoming beach sport circuits.",
      consent: true,
      createdAt: istTime(now, -3, 10, 20),
      updatedAt: istTime(now, -3, 10, 20),
    },
    {
      _id: b9,
      userId: u6,
      organisation: "West Coast Broadcast Group",
      country: "Nigeria",
      interest: "Business partnership",
      message:
        "Also interested in co-producing coastal athlete documentary stories alongside broadcast coverage.",
      consent: true,
      createdAt: istTime(now, -1, 18, 40),
      updatedAt: istTime(now, -1, 18, 40),
    },
    {
      _id: b10,
      userId: u7,
      organisation: "Riviera Youth Beach Club",
      country: "France",
      interest: "Games updates",
      message:
        "Please share confirmed calendar announcements and youth participation updates when published.",
      consent: true,
      createdAt: istTime(now, -5, 12, 15),
      updatedAt: istTime(now, -5, 12, 15),
    },
    {
      _id: b11,
      userId: u8,
      organisation: "Queensland Coastal Events",
      country: "Australia",
      interest: "Host destination",
      message:
        "Requesting host city dossier covering venue footprint, water safety, and broadcast infrastructure.",
      consent: true,
      createdAt: istTime(now, -6, 6, 45),
      updatedAt: istTime(now, -6, 6, 45),
    },
    {
      _id: b12,
      userId: u9,
      organisation: "Gulf Shore Sports Commission",
      country: "United Arab Emirates",
      interest: "Business partnership",
      message:
        "Discussing multi-year sponsorship alignment for coastal sports and youth beach initiatives.",
      consent: true,
      createdAt: istTime(now, -14, 15, 25),
      updatedAt: istTime(now, -14, 15, 25),
    },
    {
      _id: b13,
      userId: u10,
      organisation: "Federación Playa Mediterránea",
      country: "Spain",
      interest: "Federation membership",
      message:
        "Seeking membership guidelines for coastal rowing, beach tennis, and beach handball clubs in Valencia.",
      consent: true,
      createdAt: istTime(now, 0, 13, 5),
      updatedAt: istTime(now, 0, 13, 5),
    },
    {
      _id: b14,
      userId: u11,
      organisation: "Konkan Beach Games Collective",
      country: "India",
      interest: "General enquiry",
      message:
        "Question regarding volunteer coastal stewardship programs and community tournament toolkits.",
      consent: true,
      createdAt: istTime(now, -1, 11, 50),
      updatedAt: istTime(now, -1, 11, 50),
    },
    {
      _id: b15,
      userId: u12,
      organisation: "Algarve Coastal Federation",
      country: "Portugal",
      interest: "Athlete & coaching development",
      message:
        "Interested in referee and technical official exchange programs for beach rugby and beach handball.",
      consent: true,
      createdAt: istTime(now, -4, 19, 10),
      updatedAt: istTime(now, -4, 19, 10),
    },
    {
      _id: bOrphan,
      userId: missingOrphanUserId,
      organisation: "Unlinked Legacy Record",
      country: "India",
      interest: "General enquiry",
      message:
        "Synthetic orphan enquiry verifying that records without a linked user profile are excluded from lead metrics and reported separately.",
      consent: true,
      createdAt: istTime(now, 0, 7, 30),
      updatedAt: istTime(now, 0, 7, 30),
    },
  ];

  const utmCampaigns: RawSyntheticUtmCampaign[] = [
    {
      _id: "676200000000000000000001",
      userId: u1,
      businessInfoId: b1,
      route: "/",
      createdAt: istTime(now, -45, 11, 15),
      updatedAt: istTime(now, -45, 11, 15),
    },
    {
      _id: "676200000000000000000002",
      userId: u1,
      businessInfoId: b2,
      route: "/#connect",
      utm_source: "linkedin",
      utm_medium: "paid_social",
      utm_campaign: "federation-drive",
      utm_content: "coaching-card",
      createdAt: istTime(now, -3, 15, 10),
      updatedAt: istTime(now, -3, 15, 10),
    },
    {
      _id: "676200000000000000000003",
      userId: u1,
      businessInfoId: b3,
      route: "/#games",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "host-cities-2027",
      utm_content: "hero-cta",
      utm_term: "host beach games",
      clientIp: "203.0.113.10",
      userAgent: "SyntheticTestAgent/1.0",
      gclid: "SYNTHETIC_GCLID_MUST_NOT_LEAK",
      createdAt: istTime(now, 0, 14, 20),
      updatedAt: istTime(now, 0, 14, 20),
    },
    {
      _id: "676200000000000000000004",
      userId: u2,
      businessInfoId: b4,
      route: "/#business",
      utm_source: "linkedin",
      utm_medium: "sponsored",
      utm_campaign: "partner-summit-2027",
      utm_content: "carousel-b",
      utm_term: "sports-sponsorship",
      clientIp: "198.51.100.42",
      userAgent: "SyntheticTestAgent/1.0",
      fbclid: "SYNTHETIC_FBCLID_MUST_NOT_LEAK",
      platform: "linkedin",
      createdAt: istTime(now, 0, 10, 45),
      updatedAt: istTime(now, 0, 10, 45),
    },
    {
      // Campaign doc exists with NO UTM values -> must classify as unattributed
      _id: "676200000000000000000005",
      userId: u3,
      businessInfoId: b5,
      route: "/",
      clientIp: "192.0.2.55",
      createdAt: istTime(now, 0, 9, 10),
      updatedAt: istTime(now, 0, 9, 10),
    },
    // b6 intentionally has NO utm_campaigns doc to verify legacy-missing resilience
    {
      _id: "676200000000000000000007",
      userId: u5,
      businessInfoId: b7,
      route: "/#games",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "host-cities-2027",
      utm_term: "coastal games bid",
      createdAt: istTime(now, -2, 16, 30),
      updatedAt: istTime(now, -2, 16, 30),
    },
    {
      _id: "676200000000000000000008",
      userId: u6,
      businessInfoId: b8,
      route: "/#business",
      utm_source: "linkedin",
      utm_medium: "organic_social",
      utm_campaign: "media-rights-q4",
      createdAt: istTime(now, -3, 10, 20),
      updatedAt: istTime(now, -3, 10, 20),
    },
    {
      _id: "676200000000000000000009",
      userId: u6,
      businessInfoId: b9,
      route: "/#business",
      utm_source: "newsletter",
      utm_medium: "email",
      utm_campaign: "partner-brief",
      utm_content: "december-digest",
      createdAt: istTime(now, -1, 18, 40),
      updatedAt: istTime(now, -1, 18, 40),
    },
    {
      _id: "676200000000000000000010",
      userId: u7,
      businessInfoId: b10,
      route: "/",
      createdAt: istTime(now, -5, 12, 15),
      updatedAt: istTime(now, -5, 12, 15),
    },
    {
      _id: "676200000000000000000011",
      userId: u8,
      businessInfoId: b11,
      route: "/#games",
      utm_source: "instagram",
      utm_medium: "social",
      utm_campaign: "host-cities-2027",
      utm_content: "reel-shoreline",
      createdAt: istTime(now, -6, 6, 45),
      updatedAt: istTime(now, -6, 6, 45),
    },
    {
      _id: "676200000000000000000012",
      userId: u9,
      businessInfoId: b12,
      route: "/#business",
      utm_source: "linkedin",
      utm_medium: "sponsored",
      utm_campaign: "partner-summit-2027",
      createdAt: istTime(now, -14, 15, 25),
      updatedAt: istTime(now, -14, 15, 25),
    },
    {
      _id: "676200000000000000000013",
      userId: u10,
      businessInfoId: b13,
      route: "/#federation",
      utm_source: "newsletter",
      utm_medium: "email",
      utm_campaign: "federation-drive",
      utm_content: "spain-spotlight",
      createdAt: istTime(now, 0, 13, 5),
      updatedAt: istTime(now, 0, 13, 5),
    },
    {
      _id: "676200000000000000000014",
      userId: u11,
      businessInfoId: b14,
      route: "/",
      createdAt: istTime(now, -1, 11, 50),
      updatedAt: istTime(now, -1, 11, 50),
    },
    {
      _id: "676200000000000000000015",
      userId: u12,
      businessInfoId: b15,
      route: "/#sports",
      utm_source: "linkedin",
      utm_medium: "organic_social",
      utm_campaign: "coaching-exchange",
      createdAt: istTime(now, -4, 19, 10),
      updatedAt: istTime(now, -4, 19, 10),
    },
    {
      _id: "676200000000000000000099",
      userId: missingOrphanUserId,
      businessInfoId: bOrphan,
      route: "/",
      createdAt: istTime(now, 0, 7, 30),
      updatedAt: istTime(now, 0, 7, 30),
    },
  ];

  return { users, businessInfos, utmCampaigns };
}
