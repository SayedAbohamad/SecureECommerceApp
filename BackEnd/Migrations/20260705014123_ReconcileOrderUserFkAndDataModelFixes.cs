using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BackEnd.Migrations
{
    /// <inheritdoc />
    public partial class ReconcileOrderUserFkAndDataModelFixes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_orders_AspNetUsers_ApplicationUserId",
                table: "orders");

            migrationBuilder.DropIndex(
                name: "IX_orders_ApplicationUserId",
                table: "orders");

            migrationBuilder.DropColumn(
                name: "ApplicationUserId",
                table: "orders");

            migrationBuilder.AlterColumn<string>(
                name: "UserId",
                table: "SupportTickets",
                type: "nvarchar(450)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CreatedBy",
                table: "SupportTickets",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DeletedAt",
                table: "SupportTickets",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeletedBy",
                table: "SupportTickets",
                type: "nvarchar(max)",
                nullable: true);

            // defaultValue: true (not the AddColumn CLR default) so existing tickets backfill to
            // match BaseEntity.IsActive's own default and aren't retroactively marked inactive.
            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                table: "SupportTickets",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsDeleted",
                table: "SupportTickets",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedAt",
                table: "SupportTickets",
                type: "datetime2",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddColumn<string>(
                name: "UpdatedBy",
                table: "SupportTickets",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_SupportTickets_UserId",
                table: "SupportTickets",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_PromoCodes_ApplicableCategoryId",
                table: "PromoCodes",
                column: "ApplicableCategoryId");

            migrationBuilder.CreateIndex(
                name: "IX_PromoCodes_ApplicableProductId",
                table: "PromoCodes",
                column: "ApplicableProductId");

            migrationBuilder.AddForeignKey(
                name: "FK_PromoCodes_categories_ApplicableCategoryId",
                table: "PromoCodes",
                column: "ApplicableCategoryId",
                principalTable: "categories",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PromoCodes_products_ApplicableProductId",
                table: "PromoCodes",
                column: "ApplicableProductId",
                principalTable: "products",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_SupportTickets_AspNetUsers_UserId",
                table: "SupportTickets",
                column: "UserId",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PromoCodes_categories_ApplicableCategoryId",
                table: "PromoCodes");

            migrationBuilder.DropForeignKey(
                name: "FK_PromoCodes_products_ApplicableProductId",
                table: "PromoCodes");

            migrationBuilder.DropForeignKey(
                name: "FK_SupportTickets_AspNetUsers_UserId",
                table: "SupportTickets");

            migrationBuilder.DropIndex(
                name: "IX_SupportTickets_UserId",
                table: "SupportTickets");

            migrationBuilder.DropIndex(
                name: "IX_PromoCodes_ApplicableCategoryId",
                table: "PromoCodes");

            migrationBuilder.DropIndex(
                name: "IX_PromoCodes_ApplicableProductId",
                table: "PromoCodes");

            migrationBuilder.DropColumn(
                name: "CreatedBy",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "DeletedAt",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "DeletedBy",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "IsActive",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "IsDeleted",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                table: "SupportTickets");

            migrationBuilder.DropColumn(
                name: "UpdatedBy",
                table: "SupportTickets");

            migrationBuilder.AlterColumn<string>(
                name: "UserId",
                table: "SupportTickets",
                type: "nvarchar(max)",
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(450)",
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ApplicationUserId",
                table: "orders",
                type: "nvarchar(450)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_orders_ApplicationUserId",
                table: "orders",
                column: "ApplicationUserId");

            migrationBuilder.AddForeignKey(
                name: "FK_orders_AspNetUsers_ApplicationUserId",
                table: "orders",
                column: "ApplicationUserId",
                principalTable: "AspNetUsers",
                principalColumn: "Id");
        }
    }
}
