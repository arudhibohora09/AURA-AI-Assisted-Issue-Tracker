export type ProfileData = {
  name: string;
  username: string;
  email: string;
  jobTitle: string;
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  /** 0 = Sunday … 6 = Saturday. */
  workingDays: number[];
};

type ProfileSource = {
  name: string;
  email: string;
  contactEmail: string | null;
  jobTitle: string | null;
  companyName: string | null;
  companyAddress: string | null;
  companyPhone: string | null;
  workingDays: number[];
};

export function profileFor(u: ProfileSource): ProfileData {
  return {
    name: u.name,
    username: u.email,
    email: u.contactEmail ?? '',
    jobTitle: u.jobTitle ?? '',
    companyName: u.companyName ?? '',
    companyAddress: u.companyAddress ?? '',
    companyPhone: u.companyPhone ?? '',
    workingDays: u.workingDays ?? [1, 2, 3, 4, 5],
  };
}

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
