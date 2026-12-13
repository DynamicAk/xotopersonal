// Sample data for previewing the admin screens in the demo build (NEXT_PUBLIC_XOTO_DEMO_AUTH=1). Synthetic people, kept in memory only:
// a reload starts again, and nothing is sent anywhere.
import type { AuthMe } from "./backend.ts";

type Row = Record<string, unknown> & { professional_id: string; approval_status: string };

const seed = (): Row[] => [
  { professional_id: "demo-t-0001", display_name: "Meera Nair", title: "Clinical psychologist", specialization: ["sleep", "Trauma"], bio: "I work with adults on sleep, worry and low mood. A first session is a calm conversation about what is going on and what you want from therapy.", qualifications: ["M.Phil Clinical Psychology, NIMHANS"], experience_years: 8, registration_number: "RCI A12345", languages: ["English", "Hindi"], applicant_type: "therapist", approval_status: "pending", verification_document_paths: [], created_at: "2026-12-01T08:00:00Z", email: "meera@example.com" },
  { professional_id: "demo-c-0002", display_name: "Ira", title: "Unwind companion", specialization: ["Music"], bio: "Rain, chai and slow talk. Good company for a quiet evening.", qualifications: [], experience_years: null, languages: ["English"], applicant_type: "companion", approval_status: "pending", additional_data: { mood: "unwind", prompts: [{ question: "Ask me about…", answer: "The song I keep replaying this month." }, { question: "I listen best when…", answer: "You start in the middle of the story." }] }, created_at: "2026-12-03T08:00:00Z" },
  { professional_id: "demo-t-0005", display_name: "Rohan Iyer", title: "Psychiatrist", specialization: ["low", "Addiction"], bio: "Consultant psychiatrist with ten years in a city hospital. I see adults and older teens.", qualifications: ["MD Psychiatry", "DPM"], experience_years: 10, registration_number: "NMC 48211", languages: ["English", "Tamil", "Hindi"], applicant_type: "therapist", approval_status: "pending", verification_document_paths: ["verifications/demo-t-0005/registration.pdf"], created_at: "2026-12-06T08:00:00Z" },
  { professional_id: "demo-a-0003", display_name: "Arjun Deshmukh", title: "Counselling psychologist", specialization: ["work"], bio: "Work and study stress.", qualifications: ["MA Counselling Psychology"], experience_years: 5, registration_number: "RCI B2210", languages: ["English", "Marathi"], applicant_type: "therapist", approval_status: "approved", review_reason: "Registration verified with RCI.", created_at: "2026-11-20T08:00:00Z" },
  { professional_id: "demo-r-0004", display_name: "Kavya Raman", title: "Psychotherapist", specialization: ["low"], bio: "Short bio.", qualifications: [], applicant_type: "therapist", approval_status: "rejected", review_reason: "Could not verify the registration number.", created_at: "2026-11-25T08:00:00Z" },
];

const USERS = [
  { uid: "demo-admin", email: "admin@xoto.example", role: "admin", account_status: "active" },
  { uid: "demo-t-0001", email: "meera@example.com", display_name: "Meera Nair", role: "user", account_status: "active" },
  { uid: "demo-a-0003", email: "arjun@example.com", display_name: "Arjun Deshmukh", role: "professional", account_status: "active" },
  { uid: "demo-u-0006", email: "sana@example.com", role: "user", account_status: "active" },
  { uid: "demo-u-0007", email: "bot@example.com", role: "user", account_status: "suspended" },
];

const pause = () => new Promise((r) => setTimeout(r, 250));

/** The same calls as `backend`, answered from memory. */
export function createDemoAdminApi() {
  let rows = seed();
  const counts = () => ({ total: rows.length, pending: rows.filter((r) => r.approval_status === "pending").length, approved: rows.filter((r) => r.approval_status === "approved").length, rejected: rows.filter((r) => r.approval_status === "rejected").length });
  return {
    hasToken: async () => true,
    adminCheck: async () => ({ status: "authorized", role: "admin" }),
    getMe: async (): Promise<AuthMe> => ({ uid: "demo-admin", role: "admin", account_status: "active" }),
    listApplications: async (status?: "pending" | "approved" | "rejected") => { await pause(); return { items: rows.filter((r) => !status || r.approval_status === status), counts: counts() }; },
    listPending: async () => ({ items: rows.filter((r) => r.approval_status === "pending") }),
    listUsers: async () => { await pause(); return { items: USERS }; },
    review: async (uid: string, body: { decision: "approve" | "reject"; reason: string }) => {
      await pause();
      const approved = body.decision === "approve";
      rows = rows.map((r) => (r.professional_id === uid ? { ...r, approval_status: approved ? "approved" : "rejected", review_reason: body.reason } : r));
      return { professional_id: uid, approval_status: approved ? "approved" : "rejected" };
    },
    syncRole: async (uid: string) => ({ status: "synchronized", professional_id: uid }),
    setApplicantType: async (uid: string, applicant_type: "therapist" | "companion") => {
      await pause();
      rows = rows.map((r) => (r.professional_id === uid ? { ...r, applicant_type } : r));
      return { professional_id: uid, applicant_type };
    },
  };
}

export type AdminApi = ReturnType<typeof createDemoAdminApi>;
