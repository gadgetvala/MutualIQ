import { renderHtmlForItem, renderableMessageItems } from "@/services/llm/structured";
import { splitMessageSegments } from "@/services/llm/chartBlocks";
import { AssistantChartBlock } from "./AssistantChartBlock";

export function StructuredMessageContent({ content }: { content: string }) {
  const items = renderableMessageItems(content);

  return (
    <div className="space-y-3">
      {items.map((item) => {
        return (
          <div key={`${item.sequence}-${item.type}`} className="space-y-3">
            {splitMessageSegments(item.message).map((segment, index) => {
              if (segment.kind === "chart") {
                return <AssistantChartBlock key={`${item.sequence}-chart-${index}`} chart={segment.chart} />;
              }

              if (item.type === "plain-text") {
                return (
                  <div
                    key={`${item.sequence}-text-${index}`}
                    className="whitespace-pre-wrap leading-relaxed"
                  >
                    {segment.text}
                  </div>
                );
              }

              return (
                <div
                  key={`${item.sequence}-html-${index}`}
                  className="structured-rich-content leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: renderHtmlForItem({ ...item, message: segment.text }),
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
