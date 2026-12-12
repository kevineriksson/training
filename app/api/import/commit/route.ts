import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { importProgramToDatabase, type ParsedProgram } from "@/lib/import/minmax";

interface CommitBody {
  parsed: ParsedProgram;
  source: string;
  startDate: string;
}

export async function POST(request: Request) {
  const body = (await request.json()) as CommitBody;

  if (!body.parsed || !body.source || !body.startDate) {
    return NextResponse.json({ error: "Expected { parsed, source, startDate }." }, { status: 400 });
  }

  try {
    const report = await importProgramToDatabase(prisma, body.parsed, {
      source: body.source,
      startDate: body.startDate,
    });
    return NextResponse.json({ report });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
