import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json()) as { grams?: number; servings?: number; slot?: string };

  const entry = await prisma.diaryEntry.update({
    where: { id },
    data: {
      grams: body.grams,
      servings: body.servings,
      slot: body.slot as never,
    },
  });
  return NextResponse.json({ entry });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await prisma.diaryEntry.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
