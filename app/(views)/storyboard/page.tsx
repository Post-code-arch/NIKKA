import { BiblePanel } from "@/components/bible/bible-panel";
import { Board } from "@/components/storyboard/board";
import { StoryboardSide } from "@/components/storyboard/storyboard-side";

export default function StoryboardPage() {
  return (
    <>
      <StoryboardSide />
      <BiblePanel />
      <Board />
    </>
  );
}
