"use client";

import PageHeader from "@/components/admin/PageHeader";
import SurveyBuilder from "@/components/surveys/SurveyBuilder";

import BackLink from "@/components/ui/BackLink";
export default function NewSurveyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Surveys" title="New survey" subtitle={<BackLink href="/admin/surveys">All surveys</BackLink>} />
      <SurveyBuilder />
    </div>
  );
}
