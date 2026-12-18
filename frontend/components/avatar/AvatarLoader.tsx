'use client';

import dynamic from 'next/dynamic';
import { Component, ReactNode } from 'react';

const AvatarGuide = dynamic(
  () => import('./AvatarGuide'),
  { ssr: false, loading: () => null }
);

class AvatarErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { crashed: false };
  }

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  render() {
    if (this.state.crashed) return null;
    return this.props.children;
  }
}

export default function AvatarLoader() {
  return (
    <AvatarErrorBoundary>
      <AvatarGuide />
    </AvatarErrorBoundary>
  );
}
