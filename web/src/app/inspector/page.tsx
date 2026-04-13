import BrowserPreview from '@/components/BrowserPreview';

export default function InspectorPage() {
  return (
    // Negative margin overrides the layout's px-6 py-6 so the inspector fills the full remaining space
    <div className="-mx-6 -my-6 h-[calc(100vh-3.5rem)]">
      <BrowserPreview />
    </div>
  );
}
