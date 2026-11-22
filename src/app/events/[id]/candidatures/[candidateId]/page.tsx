import { notFound } from "next/navigation";
import { getCandidateDetail } from "@/lib/candidate-detail";
import { CandidateProfile } from "@/components/candidates/CandidateProfile";

interface PageProps {
  params: Promise<{
    id: string;
    candidateId: string;
  }>;
}

export default async function CandidatePage({ params }: PageProps) {
  const resolvedParams = await params;
  const candidateId = Number(resolvedParams.candidateId);

  if (isNaN(candidateId)) {
    notFound();
  }

  const candidate = await getCandidateDetail(candidateId);

  if (
    !candidate ||
    !Number.isSafeInteger(Number(resolvedParams.id)) ||
    Number(resolvedParams.id) <= 0 ||
    candidate.eventId !== Number(resolvedParams.id)
  ) {
    notFound();
  }

  return (
    <CandidateProfile
      candidate={candidate}
      eventId={Number(resolvedParams.id)}
    />
  );
}
