import { ImportForm } from "./import-form";
import { UploadForm } from "./upload-form";

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">New project</h1>
      <p className="mt-2 text-slate-400">
        Upload a video, or import one from a direct link. Transcription and clip selection run on the processing server.
      </p>
      <div className="mt-8 space-y-10">
        <section aria-labelledby="upload-heading">
          <h2 id="upload-heading" className="mb-4 text-lg font-medium">Upload a file</h2>
          <UploadForm />
        </section>
        <section aria-labelledby="import-heading">
          <h2 id="import-heading" className="mb-4 text-lg font-medium">Import from a direct link</h2>
          <ImportForm />
        </section>
      </div>
    </div>
  );
}
