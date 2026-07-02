import { prisma } from "./prisma";

export interface ProfileData {
  businessName: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  paymentInstructions: string | null;
  brandColor: string;
  defaultTemplate: string;
  language: string;
  currency: string;
}

export const EMPTY_PROFILE: ProfileData = {
  businessName: "",
  logoUrl: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  paymentInstructions: null,
  brandColor: "#4f46e5",
  defaultTemplate: "modern",
  language: "en",
  currency: "USD",
};

export async function getProfile(): Promise<ProfileData> {
  const profile = await prisma.businessProfile.findFirst();
  return profile ?? EMPTY_PROFILE;
}
