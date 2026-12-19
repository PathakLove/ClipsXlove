import { UploadForm } from "./upload-form";

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">New project</h1>
      <p className="mt-2 text-slate-400">
        Upload a video. Transcription and clip selection run on the processing server, and you will see live progress.
      </p>
      <div className="mt-8">
        <UploadForm />
      </div>
    </div>
  );
}
