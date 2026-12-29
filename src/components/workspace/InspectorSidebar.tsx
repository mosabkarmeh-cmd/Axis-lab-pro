import React from 'react';
import { DynamicParamsForm } from '../DynamicParamsForm';

export type InspectorSidebarProps = React.ComponentProps<typeof DynamicParamsForm>;

export const InspectorSidebar = React.memo(function InspectorSidebar(props: InspectorSidebarProps) {
  return <DynamicParamsForm {...props} />;
});
