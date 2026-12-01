import { ModelBayView } from "@/components/model-bay-view";

export const metadata = { title: "Model Bay · Brain" };

// Hikari's Model Bay, full screen: a real 3D model built live in the capsule.
export default function ModelBayPage() {
  return <ModelBayView />;
}
