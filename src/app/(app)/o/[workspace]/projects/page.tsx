'use client';

// ⚡ ENTERPRISE: Use LazyRoutes instead of direct import για bundle optimization
import { ProjectRoutes } from '@/components/projects/project-routes';

export default function ProjectsPage() {
  const Projects = ProjectRoutes.Projects;
  return <Projects />;
}
