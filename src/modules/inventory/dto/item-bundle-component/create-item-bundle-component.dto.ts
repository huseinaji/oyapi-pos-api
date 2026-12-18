import { PickType } from "@nestjs/swagger";
import { BaseItemBundleComponentDto } from "./base-item-bundle-component.dto";
import { IsInt, Min } from "class-validator";

export class CreateItemBundleComponentDto extends PickType(
  BaseItemBundleComponentDto,
  ['componentItemId', 'qty'],
) {
  @IsInt()
  @Min(1)
  qty: number;
}