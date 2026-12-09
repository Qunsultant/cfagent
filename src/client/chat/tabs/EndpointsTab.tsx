import React from "react";
import { McpApiExplorer } from "../../McpApiExplorer";
import { PageSection, PageTemplate } from "../../components/ui";

export interface EndpointsTabProps {
}

export function EndpointsTab({}: EndpointsTabProps) {
  return (
    <PageTemplate
      title="MCP Explorer"
      scopeNote="Interactive Model Context Protocol (MCP) tool and REST endpoint testing suite"
    >
      <PageSection>
        <McpApiExplorer />
      </PageSection>
    </PageTemplate>
  );
}
